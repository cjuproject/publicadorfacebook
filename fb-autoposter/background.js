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
    'executandoTurno', 'ultimoGrupoPostado', 'gruposPostados'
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
    const alternativo = escolherProximoIndiceValido(fila, idx + 1, ultimoNorm, data.gruposPostados);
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

  let resultado = { ok: false, motivo: 'sem resposta' };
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
          const escopos = [
            document.querySelector('div[role="dialog"]'),
            document.querySelector('form[method="POST"]'),
            document
          ].filter(Boolean);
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

        for (let t = 1; t <= 6; t++) {
          const btn = await esperar(acharBotaoPostar, 5000);
          if (!btn) {
            await sleep(1500);
            continue;
          }
          cliqueReal(btn);
          const t0 = Date.now();
          while (Date.now() - t0 < 8000) {
            if (!document.querySelector('div[role="dialog"]')) {
              return { ok: true, tentativa: t };
            }
            await sleep(500);
          }
        }

        return { ok: false, motivo: 'modal não fechou (aprovação/revisão/bloqueio)' };
      }
    });
    resultado = inj?.result || resultado;
  } catch (err) {
    resultado = { ok: false, motivo: err.message };
  }

  const postadosAtualizados = Array.from(new Set([...(data.gruposPostados || []), grupoNorm]));

  await appendLog(
    resultado.ok
      ? `Publicado no grupo ${idx + 1}/${fila.length}.`
      : `Falha no grupo ${idx + 1}/${fila.length}: ${resultado.motivo}.`
  );

  const atual = await chrome.storage.local.get(['filaAtiva']);
  if (!atual.filaAtiva) {
    await chrome.storage.local.set({
      executandoTurno: false,
      proximoPostEm: 0,
      statusFila: 'Parada',
      ultimoGrupoPostado: grupoNorm,
      gruposPostados: postadosAtualizados
    });
    return;
  }

  const proximoIdx = escolherProximoIndiceValido(fila, idx + 1, grupoNorm, postadosAtualizados);
  if (proximoIdx === -1) {
    await chrome.storage.local.set({
      filaAtiva: false,
      executandoTurno: false,
      indiceAtual: 0,
      proximoPostEm: 0,
      statusFila: 'Concluída',
      ultimoGrupoPostado: grupoNorm,
      gruposPostados: postadosAtualizados
    });
    await appendLog('Todas as publicações da fila foram concluídas sem repetir grupo em sequência.');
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