const ALARME_FILA = 'fb_autoposter_turno';
let abaTrabalhoId = null;

function normalizarUrlGrupo(url) {
  try {
    const u = new URL(url);
    const m = u.pathname.match(/\/groups\/([^/]+)/i);
    if (m && m[1]) {
      return `https://www.facebook.com/groups/${m[1].toLowerCase()}/`;
    }
    return `${u.origin}${u.pathname}`.replace(/\/+$/, '/');
  } catch (_) {
    return String(url || '').trim();
  }
}

function deduplicarFilaSemRepetirSequencia(lista) {
  const unicos = [];
  const vistos = new Set();

  for (const item of lista || []) {
    const norm = normalizarUrlGrupo(item);
    if (!norm || vistos.has(norm)) continue;
    vistos.add(norm);
    unicos.push(norm);
  }

  if (unicos.length > 1 && unicos[0] === unicos[unicos.length - 1]) {
    const ultimo = unicos.pop();
    unicos.splice(1, 0, ultimo);
  }

  return unicos;
}

async function appendLog(texto) {
  const d = await chrome.storage.local.get(['logsFila']);
  const logs = Array.isArray(d.logsFila) ? d.logsFila.slice(-150) : [];
  logs.push(`[${new Date().toLocaleTimeString('pt-BR')}] ${texto}`);
  await chrome.storage.local.set({ logsFila: logs });
}

async function obterOuCriarAbaTrabalho(url) {
  if (abaTrabalhoId !== null) {
    try {
      const tab = await chrome.tabs.get(abaTrabalhoId);
      if (tab?.id) {
        await chrome.tabs.update(tab.id, { url, active: false });
        return tab.id;
      }
    } catch (_) {
      abaTrabalhoId = null;
    }
  }

  const tab = await chrome.tabs.create({ url, active: false });
  abaTrabalhoId = tab.id;
  return tab.id;
}

function esperarCarregamento(tabId, timeoutMs = 20000) {
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      chrome.tabs.onUpdated.removeListener(onUpdated);
      resolve(false);
    }, timeoutMs);

    function onUpdated(id, info) {
      if (id === tabId && info.status === 'complete') {
        clearTimeout(timer);
        chrome.tabs.onUpdated.removeListener(onUpdated);
        setTimeout(() => resolve(true), 2500);
      }
    }
    chrome.tabs.onUpdated.addListener(onUpdated);
  });
}

function escolherProximoIndiceValido(fila, indiceSugerido, ultimoGrupoPostado, gruposPostados) {
  if (!Array.isArray(fila) || fila.length <= 1) return -1;

  const postadosSet = new Set(gruposPostados || []);
  const ultimoNorm = normalizarUrlGrupo(ultimoGrupoPostado);

  if (indiceSugerido >= 0 && indiceSugerido < fila.length) {
    const cand = normalizarUrlGrupo(fila[indiceSugerido]);
    if (cand !== ultimoNorm && !postadosSet.has(cand)) {
      return indiceSugerido;
    }
  }

  for (let offset = 0; offset < fila.length; offset++) {
    const i = (indiceSugerido + offset) % fila.length;
    const cand = normalizarUrlGrupo(fila[i]);
    if (cand !== ultimoNorm && !postadosSet.has(cand)) {
      return i;
    }
  }

  return -1;
}

async function executarTurnoFila() {
  const data = await chrome.storage.local.get([
    'filaAtiva', 'filaGrupos', 'indiceAtual', 'delayMin', 'delayMax',
    'executandoTurno', 'ultimoGrupoPostado', 'gruposPostados', 'gruposTentados'
  ]);

  if (!data.filaAtiva || !Array.isArray(data.filaGrupos) || data.executandoTurno) {
    return;
  }

  const fila = deduplicarFilaSemRepetirSequencia(data.filaGrupos);
  if (fila.length <= 1) {
    await chrome.storage.local.set({
      filaAtiva: false,
      executandoTurno: false,
      proximoPostEm: 0,
      statusFila: 'Parada'
    });
    await appendLog('Selecione pelo menos 2 grupos diferentes para iniciar a fila.');
    return;
  }

  let idx = data.indiceAtual || 0;
  const ultimoNorm = normalizarUrlGrupo(data.ultimoGrupoPostado);
  if (idx < fila.length && normalizarUrlGrupo(fila[idx]) === ultimoNorm) {
    const alternativo = escolherProximoIndiceValido(fila, idx + 1, ultimoNorm, data.gruposTentados || data.gruposPostados);
    if (alternativo === -1) {
      await chrome.storage.local.set({
        filaAtiva: false,
        executandoTurno: false,
        proximoPostEm: 0,
        statusFila: 'Concluída'
      });
      await appendLog('Fila encerrada: todos os grupos já foram usados sem repetir em sequência.');
      return;
    }
    idx = alternativo;
  }

  if (idx >= fila.length) {
    await chrome.storage.local.set({
      filaAtiva: false,
      executandoTurno: false,
      proximoPostEm: 0,
      statusFila: 'Concluída'
    });
    await appendLog('Fila finalizada.');
    return;
  }

  await chrome.storage.local.set({
    filaGrupos: fila,
    indiceAtual: idx,
    executandoTurno: true,
    proximoPostEm: 0,
    statusFila: `Postando ${idx + 1}/${fila.length}`
  });

  const grupoUrl = fila[idx];
  const grupoNorm = normalizarUrlGrupo(grupoUrl);
  const turnoId = `${Date.now()}_${idx}`;
  await appendLog(`Abrindo grupo ${idx + 1}/${fila.length}: ${grupoUrl}`);

  const tabId = await obterOuCriarAbaTrabalho(grupoUrl);
  await esperarCarregamento(tabId);

  let resultado = { ok: false, estado: 'Sem resposta — confira antes de reenviar' };
  try {
    const [inj] = await chrome.scripting.executeScript({
      target: { tabId },
      args: [turnoId],
      func: async (idTurno) => {
        if (window.__fbAutoPosterTurno === idTurno) {
          return { ok: false, motivo: 'turno duplicado ignorado' };
        }
        window.__fbAutoPosterTurno = idTurno;
        window.__fbImagemAnexadaTurno = false;

        const sleep = (ms) => new Promise(r => setTimeout(r, ms));
        const cliqueReal = (el) => {
          if (!el) return;
          el.scrollIntoView({ block: 'center', behavior: 'instant' });
          const opts = { bubbles: true, cancelable: true, view: window };
          el.dispatchEvent(new PointerEvent('pointerdown', opts));
          el.dispatchEvent(new MouseEvent('mousedown', opts));
          el.dispatchEvent(new MouseEvent('mouseup', opts));
          el.click();
        };
        const esperar = async (fn, timeout = 15000) => {
          const ini = Date.now();
          while (Date.now() - ini < timeout) {
            const v = fn();
            if (v) return v;
            await sleep(500);
          }
          return null;
        };
        const dataURLtoFile = (dataurl, filename, mimeType) => {
          const arr = dataurl.split(',');
          const bstr = atob(arr[1]);
          let n = bstr.length;
          const u8arr = new Uint8Array(n);
          while (n--) u8arr[n] = bstr.charCodeAt(n);
          return new File([u8arr], filename, { type: mimeType });
        };
        const acharBotaoPostar = () => {
          const escopos = [dialog];
          const rotulos = ['postar', 'publicar', 'post', 'publish'];
          for (const escopo of escopos) {
            const btns = Array.from(escopo.querySelectorAll('div[role="button"], button'));
            const alvo = btns.find(el => {
              const rect = el.getBoundingClientRect();
              if (rect.width < 40 || rect.height < 24) return false;
              const aria = (el.getAttribute('aria-label') || '').trim().toLowerCase();
              const txt = (el.innerText || '').trim().toLowerCase();
              const disabled = el.getAttribute('aria-disabled') === 'true' || el.disabled === true;
              return !disabled && (rotulos.includes(aria) || rotulos.includes(txt));
            });
            if (alvo) return alvo;
          }
          return null;
        };

        const cfg = await chrome.storage.local.get(['mensagem', 'imagemSalva']);
        const abrir = await esperar(() => {
          const els = Array.from(document.querySelectorAll('span, div[role="button"]'));
          return els.find(el => {
            const t = (el.innerText || '').toLowerCase();
            return t.includes('escreva algo') || t.includes('write something') || t.includes('crie uma publicação');
          });
        }, 15000);
        if (!abrir) return { ok: false, motivo: 'composer não encontrado' };

        cliqueReal(abrir);
        const dialog = await esperar(() => document.querySelector('div[role="dialog"]'), 10000);
        if (!dialog) return { ok: false, motivo: 'modal não abriu' };

        if (cfg.imagemSalva?.dataUrl) {
          const jaTemImagem =
            dialog.querySelector('img[src^="blob:"]') ||
            dialog.querySelector('[aria-label*="Remover foto"], [aria-label*="Remove photo"]');

          if (!jaTemImagem && !window.__fbImagemAnexadaTurno) {
            const fileInput = await esperar(() => dialog.querySelector('input[type="file"]'), 6000);
            if (fileInput && !fileInput.dataset.fbAnexado) {
              fileInput.dataset.fbAnexado = '1';
              window.__fbImagemAnexadaTurno = true;

              const file = dataURLtoFile(
                cfg.imagemSalva.dataUrl,
                cfg.imagemSalva.name,
                cfg.imagemSalva.type
              );
              const dt = new DataTransfer();
              dt.items.add(file);
              fileInput.files = dt.files;
              fileInput.dispatchEvent(new Event('change', { bubbles: true }));
              await sleep(4500);
            }
          }
        }

        if (cfg.mensagem) {
          const editor = await esperar(() => dialog.querySelector('div[contenteditable="true"]'), 8000);
          if (editor) {
            cliqueReal(editor);
            editor.focus();
            if (!(editor.innerText || '').trim()) {
              document.execCommand('insertText', false, cfg.mensagem);
              editor.dispatchEvent(new InputEvent('input', { bubbles: true, data: cfg.mensagem }));
            }
            await sleep(2000);
          }
        }

        const enviarUmaVez = async () => {
          const btn = await esperar(acharBotaoPostar, 15000);
          if (!btn || !dialog.isConnected) return { ok: false, motivo: 'botão indisponível' };
          const avisos = () => Array.from(document.querySelectorAll(
            '[role="alert"], [role="status"], [aria-live="polite"], [aria-live="assertive"]'
          )).filter(el => el.getClientRects().length && !el.closest('[contenteditable="true"], [role="article"]'))
            .map(el => el.innerText.trim().toLowerCase().replace(/\s+/g, ' '));
          const anteriores = new Set(avisos());
          cliqueReal(btn);
          for (let i = 0; i < 48; i++) {
            await sleep(250);
            const novos = avisos().filter(txt => !anteriores.has(txt));
            if (novos.some(txt => /não foi possível publicar|couldn't post|failed to post/.test(txt)))
              return { ok: false, motivo: 'Facebook informou erro de publicação' };
            if (novos.some(txt => /pendente de aprovação|aguardando aprovação|enviad[ao] para aprovação|pending approval|submitted for approval/.test(txt)))
              return { ok: false, estado: 'Aguardando aprovação' };
            if (!dialog.isConnected && novos.some(txt =>
              /^(?:(?:sua )?publicação (?:foi publicada|publicada|realizada com sucesso)|(?:your )?post (?:was )?published|your post has been published)[.!]?(?: (?:ver publicação|view post))?$/.test(txt)))
              return { ok: true };
          }
          return { ok: false, estado: 'Sem confirmação — confira antes de reenviar' };
        };
        return await enviarUmaVez();
      }
    });
    resultado = inj?.result || resultado;
  } catch (err) {
    resultado = { ok: false, estado: `Sem confirmação (${err.message})` };
  }

  const confirmados = data.gruposPostados || [];
  const tentados = [...new Set([...(data.gruposTentados || confirmados), grupoNorm])];
  const postadosAtualizados = resultado.ok ? [...new Set([...confirmados, grupoNorm])] : confirmados;

  await appendLog(
    resultado.ok
      ? `Publicado no grupo ${idx + 1}/${fila.length}.`
      : resultado.estado ? `Grupo ${idx + 1}/${fila.length} — ${resultado.estado}.`
      : `Falha no grupo ${idx + 1}/${fila.length}: ${resultado.motivo}.`
  );

  const atual = await chrome.storage.local.get(['filaAtiva']);
  if (!atual.filaAtiva) {
    await chrome.storage.local.set({
      executandoTurno: false,
      proximoPostEm: 0,
      statusFila: 'Parada',
      ultimoGrupoPostado: grupoNorm,
      gruposTentados: tentados,
      gruposPostados: postadosAtualizados
    });
    return;
  }

  const proximoIdx = escolherProximoIndiceValido(fila, idx + 1, grupoNorm, tentados);
  if (proximoIdx === -1) {
    await chrome.storage.local.set({
      filaAtiva: false,
      executandoTurno: false,
      indiceAtual: 0,
      proximoPostEm: 0,
      statusFila: 'Concluída',
      ultimoGrupoPostado: grupoNorm,
      gruposTentados: tentados,
      gruposPostados: postadosAtualizados
    });
    await appendLog(`Fila encerrada. Publicações confirmadas: ${postadosAtualizados.length}/${fila.length}. Confira o registro de cada grupo.`);
    return;
  }

  const minSeg = Math.max(30, parseInt(data.delayMin, 10) || 60);
  const maxSeg = Math.max(minSeg, parseInt(data.delayMax, 10) || 120);
  const esperaSeg = Math.floor(Math.random() * (maxSeg - minSeg + 1)) + minSeg;
  const proximoPostEm = Date.now() + esperaSeg * 1000;

  await chrome.storage.local.set({
    indiceAtual: proximoIdx,
    executandoTurno: false,
    proximoPostEm,
    statusFila: `Aguardando ${esperaSeg}s`,
    ultimoGrupoPostado: grupoNorm,
    gruposTentados: tentados,
    gruposPostados: postadosAtualizados
  });

  await appendLog(`Próximo envio em ${esperaSeg}s (grupo ${proximoIdx + 1}/${fila.length}).`);
  chrome.alarms.create(ALARME_FILA, { when: proximoPostEm });
}

chrome.action.onClicked.addListener(async () => {
  const url = chrome.runtime.getURL('app.html');
  const abas = await chrome.tabs.query({ url });
  if (abas.length > 0) {
    chrome.tabs.update(abas[0].id, { active: true });
  } else {
    chrome.tabs.create({ url });
  }
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === ALARME_FILA) {
    executarTurnoFila();
  }
});

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.acao === 'INICIAR_FILA') {
    (async () => {
      chrome.alarms.clear(ALARME_FILA);
      const d = await chrome.storage.local.get(['filaGrupos']);
      const filaLimpa = deduplicarFilaSemRepetirSequencia(d.filaGrupos || []);

      if (filaLimpa.length <= 1) {
        await chrome.storage.local.set({
          filaAtiva: false,
          executandoTurno: false,
          proximoPostEm: 0,
          statusFila: 'Parada'
        });
        await appendLog('Selecione pelo menos 2 grupos diferentes para iniciar a fila.');
        sendResponse({ ok: false });
        return;
      }

      await chrome.storage.local.set({
        filaGrupos: filaLimpa,
        filaAtiva: true,
        executandoTurno: false,
        indiceAtual: 0,
        proximoPostEm: 0,
        ultimoGrupoPostado: '',
        gruposTentados: [],
        gruposPostados: [],
        logsFila: [],
        statusFila: 'Iniciando...'
      });
      executarTurnoFila();
      sendResponse({ ok: true });
    })();
    return true;
  }

  if (msg?.acao === 'PARAR_FILA') {
    (async () => {
      chrome.alarms.clear(ALARME_FILA);
      await chrome.storage.local.set({
        filaAtiva: false,
        executandoTurno: false,
        proximoPostEm: 0,
        statusFila: 'Parada'
      });
      await appendLog('Fila interrompida pelo usuário.');
      sendResponse({ ok: true });
    })();
    return true;
  }
});