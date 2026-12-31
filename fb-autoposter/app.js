const LIMITE_CARACTERES = 63206;
let gruposCarregados = [];
let buscando = false;
let lendoImagem = false;
let imagemSalva = null;

const logEl = document.getElementById('log');
const listaEl = document.getElementById('listaGrupos');
const contadorEl = document.getElementById('contadorGrupos');
const fbStatusEl = document.getElementById('fbStatus');
const mensagemEl = document.getElementById('mensagem');
const charCountEl = document.getElementById('charCount');
const charInfoEl = document.getElementById('charInfo');
const timerStatusEl = document.getElementById('timerStatus');
const timerCountdownEl = document.getElementById('timerCountdown');
const timerProgressoEl = document.getElementById('timerProgresso');

let estadoFilaLocal = {
  filaAtiva: false,
  proximoPostEm: 0,
  indiceAtual: 0,
  filaGrupos: [],
  statusFila: 'Parada'
};

function addLog(msg) {
  const hora = new Date().toLocaleTimeString('pt-BR');
  logEl.textContent += `[${hora}] ${msg}\n`;
  logEl.scrollTop = logEl.scrollHeight;
}

function renderizarLogs(logs) {
  logEl.textContent = (Array.isArray(logs) ? logs : []).join('\n');
  logEl.scrollTop = logEl.scrollHeight;
}

function formatarTempo(seg) {
  const s = Math.max(0, Math.floor(seg));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

function atualizarPainelFila() {
  for (const id of ['btnIniciar','imagemInput','btnRemoverImg','btnPuxarGrupos','mensagem','delayMin','delayMax']) {
    document.getElementById(id).disabled = estadoFilaLocal.filaAtiva || buscando || lendoImagem;
  }
  const total = Array.isArray(estadoFilaLocal.filaGrupos) ? estadoFilaLocal.filaGrupos.length : 0;
  const atual = total > 0 ? Math.min((estadoFilaLocal.indiceAtual || 0) + 1, total) : 0;

  timerStatusEl.textContent =
    estadoFilaLocal.statusFila || (estadoFilaLocal.filaAtiva ? 'Ativa' : 'Parada');
  timerProgressoEl.textContent = `${atual} / ${total}`;

  if (estadoFilaLocal.filaAtiva && estadoFilaLocal.proximoPostEm > Date.now()) {
    const restSeg = (estadoFilaLocal.proximoPostEm - Date.now()) / 1000;
    timerCountdownEl.textContent = formatarTempo(restSeg);
  } else {
    timerCountdownEl.textContent = '--:--';
  }
}

function atualizarContadorCaracteres() {
  const len = mensagemEl.value.length;
  charCountEl.textContent = `${len.toLocaleString('pt-BR')} / ${LIMITE_CARACTERES.toLocaleString('pt-BR')}`;
  if (len >= LIMITE_CARACTERES) {
    charInfoEl.classList.add('limit');
  } else {
    charInfoEl.classList.remove('limit');
  }
}

function atualizarContadorGrupos() {
  const total = document.querySelectorAll('.chk-grupo:checked').length;
  contadorEl.textContent = `${total} selecionado(s) de ${gruposCarregados.length}`;
}

function atualizarPreviewImagem() {
  const preview = document.getElementById('imgPreview');
  if (imagemSalva && imagemSalva.dataUrl) {
    document.getElementById('imgThumb').src = imagemSalva.dataUrl;
    document.getElementById('imgName').textContent = imagemSalva.name;
    preview.style.display = 'flex';
  } else {
    preview.style.display = 'none';
    document.getElementById('imagemInput').value = '';
  }
}

function renderizarGrupos(filtro = '') {
  const termo = filtro.toLowerCase().trim();
  const filtrados = gruposCarregados.filter(g =>
    g.nome.toLowerCase().includes(termo) || g.url.toLowerCase().includes(termo)
  );

  if (filtrados.length === 0) {
    listaEl.innerHTML = '<div class="empty">Nenhum grupo encontrado.</div>';
    atualizarContadorGrupos();
    return;
  }

  listaEl.replaceChildren();
  for (const g of filtrados) {
    const item = document.createElement('label');
    item.className = 'group-item';
    item.style.cssText = 'font-weight:normal; margin:0; cursor:pointer';
    const check = document.createElement('input');
    check.type = 'checkbox';
    check.className = 'chk-grupo';
    check.dataset.url = g.url;
    check.checked = g.selecionado;
    const info = document.createElement('div');
    info.className = 'group-info';
    for (const [classe, texto] of [['group-name', g.nome], ['group-url', g.url]]) {
      const campo = document.createElement('div');
      campo.className = classe;
      campo.textContent = texto;
      info.append(campo);
    }
    item.append(check, info);
    listaEl.append(item);
  }

  document.querySelectorAll('.chk-grupo').forEach(chk => {
    chk.addEventListener('change', (e) => {
      const target = gruposCarregados.find(g => g.url === e.target.dataset.url);
      if (target) target.selecionado = e.target.checked;
      chrome.storage.local.set({ gruposSalvos: gruposCarregados });
      atualizarContadorGrupos();
    });
  });

  atualizarContadorGrupos();
}

async function verificarAbaFacebook() {
  const abasFB = await chrome.tabs.query({ url: '*://*.facebook.com/*' });
  if (abasFB.length > 0) {
    fbStatusEl.textContent = 'Facebook: conectado';
    fbStatusEl.className = 'badge ok';
    return abasFB[0];
  } else {
    fbStatusEl.textContent = 'Facebook: desconectado';
    fbStatusEl.className = 'badge err';
    return null;
  }
}

async function lerGruposDaAbaAberta() {
  const aba = await verificarAbaFacebook();
  if (!aba) {
    addLog('Nenhuma aba do Facebook aberta. Deixe o Facebook aberto e logado em uma aba.');
    return null;
  }

  addLog(`Buscando todos os grupos na sessão da aba ${aba.id}...`);

  const selecoesAnteriores = new Map(
    gruposCarregados.map(g => [g.url, Boolean(g.selecionado)])
  );

  try {
    const [res] = await chrome.scripting.executeScript({
      target: { tabId: aba.id },
      func: async () => {
        const ignorar = new Set([
          'feed', 'discover', 'joins', 'notifications', 'create',
          'category', 'categories', 'search', 'media', 'files', 'members', ''
        ]);
        const mapa = new Map();

        const adicionar = (slug, nome) => {
          if (!slug || ignorar.has(slug) || (/^\d+$/.test(slug) === false && slug.length < 2)) return;
          const urlLimpa = `https://www.facebook.com/groups/${slug}/`;
          const nomeLimpo = (nome || '')
            .replace(/\\u([0-9a-fA-F]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)))
            .replace(/\\\//g, '/')
            .replace(/\s+/g, ' ')
            .trim();

          if (nomeLimpo.length >= 2) {
            const atual = mapa.get(urlLimpa);
            if (!atual || nomeLimpo.length > atual.nome.length) {
              mapa.set(urlLimpa, { nome: nomeLimpo, url: urlLimpa, selecionado: false });
            }
          }
        };

        const extrairDoHtml = (html) => {
          const padroes = [
            /"url"\s*:\s*"https?:\\\/\\\/(?:www\.|m\.)?facebook\.com\\\/groups\\\/([^"\\/?#]+)\\\/?"[^}]{0,260}?"name"\s*:\s*"([^"]{2,120})"/g,
            /"\/groups\/([^"\\/?#]+)\/?".{0,220}?"name"\s*:\s*"([^"]{2,120})"/g,
            /groups\/([a-zA-Z0-9._-]+)\/?["'][^>]*>([^<]{2,100})</g
          ];

          for (const rx of padroes) {
            let m;
            while ((m = rx.exec(html)) !== null) {
              adicionar(m[1], m[2]);
            }
          }
        };

        const extrairDoDom = () => {
          document.querySelectorAll('a[href*="/groups/"]').forEach(a => {
            const m = (a.href || '').match(/facebook\.com\/groups\/([^\/\?#]+)/);
            if (!m) return;
            const slug = m[1];
            if (ignorar.has(slug)) return;
            const aria = a.getAttribute('aria-label') || '';
            const texto = (a.innerText || aria || '').split('\n')[0].trim();
            adicionar(slug, texto);
          });
        };

        for (const rota of ['https://www.facebook.com/groups/joins/', 'https://www.facebook.com/groups/']) {
          try {
            const r = await fetch(rota, { credentials: 'include' });
            if (r.ok) {
              const html = await r.text();
              extrairDoHtml(html);
            }
          } catch (_) {}
        }

        extrairDoDom();

        if (location.pathname.includes('/groups/joins')) {
          let alturaAnterior = 0;
          let ciclosEstaveis = 0;
          for (let i = 0; i < 20; i++) {
            extrairDoDom();
            window.scrollTo(0, document.body.scrollHeight);
            await new Promise(r => setTimeout(r, 900));
            const alturaAtual = document.body.scrollHeight;
            if (alturaAtual === alturaAnterior) {
              ciclosEstaveis++;
              if (ciclosEstaveis >= 2) break;
            } else {
              ciclosEstaveis = 0;
              alturaAnterior = alturaAtual;
            }
          }
          extrairDoDom();
        }

        return {
          grupos: Array.from(mapa.values()),
          jaEstavaEmJoins: location.pathname.includes('/groups/joins')
        };
      }
    });

    let payload = res?.result || { grupos: [], jaEstavaEmJoins: false };

    if (payload.grupos.length <= 1 && !payload.jaEstavaEmJoins) {
      addLog('Carregando lista completa em /groups/joins/ na aba do Facebook...');
      await chrome.tabs.update(aba.id, { url: 'https://www.facebook.com/groups/joins/' });

      await new Promise((resolve) => {
        const timeout = setTimeout(() => {
          chrome.tabs.onUpdated.removeListener(onUpdated);
          resolve();
        }, 12000);

        function onUpdated(tabId, info) {
          if (tabId === aba.id && info.status === 'complete') {
            clearTimeout(timeout);
            chrome.tabs.onUpdated.removeListener(onUpdated);
            setTimeout(resolve, 2500);
          }
        }
        chrome.tabs.onUpdated.addListener(onUpdated);
      });

      const [res2] = await chrome.scripting.executeScript({
        target: { tabId: aba.id },
        func: async () => {
          const ignorar = new Set([
            'feed', 'discover', 'joins', 'notifications', 'create',
            'category', 'categories', 'search', 'media', 'files', 'members', ''
          ]);
          const mapa = new Map();

          const coletar = () => {
            document.querySelectorAll('a[href*="/groups/"]').forEach(a => {
              const m = (a.href || '').match(/facebook\.com\/groups\/([^\/\?#]+)/);
              if (!m) return;
              const slug = m[1];
              if (ignorar.has(slug)) return;
              const nome = (a.innerText || a.getAttribute('aria-label') || '').split('\n')[0].trim();
              if (nome.length >= 2) {
                const urlLimpa = `https://www.facebook.com/groups/${slug}/`;
                if (!mapa.has(urlLimpa) || nome.length > mapa.get(urlLimpa).nome.length) {
                  mapa.set(urlLimpa, { nome, url: urlLimpa, selecionado: false });
                }
              }
            });
          };

          let alturaAnterior = 0;
          let ciclosEstaveis = 0;
          for (let i = 0; i < 20; i++) {
            coletar();
            window.scrollTo(0, document.body.scrollHeight);
            await new Promise(r => setTimeout(r, 900));
            const alturaAtual = document.body.scrollHeight;
            if (alturaAtual === alturaAnterior) {
              ciclosEstaveis++;
              if (ciclosEstaveis >= 2) break;
            } else {
              ciclosEstaveis = 0;
              alturaAnterior = alturaAtual;
            }
          }
          coletar();
          return Array.from(mapa.values());
        }
      });

      payload.grupos = res2?.result || [];
    }

    return payload.grupos.map(g => ({
      ...g,
      selecionado: selecoesAnteriores.get(g.url) || false
    }));
  } catch (err) {
    addLog('Erro ao ler a aba do Facebook: ' + err.message);
    return null;
  }
}

setInterval(atualizarPainelFila, 1000);

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local') return;
  for (const k of ['filaAtiva', 'proximoPostEm', 'indiceAtual', 'filaGrupos', 'statusFila']) {
    if (changes[k]) estadoFilaLocal[k] = changes[k].newValue;
  }
  if (changes.logsFila) renderizarLogs(changes.logsFila.newValue);
  atualizarPainelFila();
});

chrome.storage.local.get([
  'gruposSalvos', 'mensagem', 'delayMin', 'delayMax', 'imagemSalva',
  'filaAtiva', 'proximoPostEm', 'indiceAtual', 'filaGrupos', 'statusFila', 'logsFila'
], (data) => {
  if (data.mensagem) mensagemEl.value = data.mensagem;
  if (data.delayMin) document.getElementById('delayMin').value = data.delayMin;
  if (data.delayMax) document.getElementById('delayMax').value = data.delayMax;
  if (data.imagemSalva) {
    imagemSalva = data.imagemSalva;
    atualizarPreviewImagem();
  }
  atualizarContadorCaracteres();
  verificarAbaFacebook();

  estadoFilaLocal = {
    filaAtiva: Boolean(data.filaAtiva),
    proximoPostEm: data.proximoPostEm || 0,
    indiceAtual: data.indiceAtual || 0,
    filaGrupos: Array.isArray(data.filaGrupos) ? data.filaGrupos : [],
    statusFila: data.statusFila || 'Parada'
  };
  atualizarPainelFila();

  if (Array.isArray(data.logsFila) && data.logsFila.length > 0) {
    renderizarLogs(data.logsFila);
  } else {
    addLog('Painel pronto. Clique em "Puxar meus grupos".');
  }

  if (Array.isArray(data.gruposSalvos) && data.gruposSalvos.length > 0) {
    gruposCarregados = data.gruposSalvos;
    renderizarGrupos();
    addLog(`${gruposCarregados.length} grupos carregados do cache local.`);
  }
});

mensagemEl.addEventListener('input', atualizarContadorCaracteres);

document.getElementById('imagemInput').addEventListener('change', (e) => {
  const file = e.target.files[0];
  if (!file) return;

  if (file.size > 4 * 1024 * 1024) {
    addLog('Imagem muito grande. Use uma imagem de até 4 MB.');
    e.target.value = '';
    return;
  }

  lendoImagem = true;
  atualizarPainelFila();
  const reader = new FileReader();
  reader.onload = async () => {
    const novaImagem = {
      name: file.name,
      type: file.type,
      dataUrl: reader.result
    };
    const salva = await enviarComando({ acao: 'ALTERAR_IMAGEM', imagemSalva: novaImagem });
    lendoImagem = false;
    atualizarPainelFila();
    if (!salva) return;
    imagemSalva = novaImagem;
    atualizarPreviewImagem();
    addLog(`Imagem anexada: ${file.name}`);
  };
  reader.onerror = () => {
    lendoImagem = false;
    atualizarPainelFila();
    addLog('Falha ao ler a imagem.');
  };
  reader.readAsDataURL(file);
});

document.getElementById('btnRemoverImg').addEventListener('click', async () => {
  if (!await enviarComando({ acao: 'ALTERAR_IMAGEM', imagemSalva: null })) return;
  imagemSalva = null;
  atualizarPreviewImagem();
  addLog('Imagem removida.');
});

document.getElementById('btnConectarFB').addEventListener('click', async () => {
  const aba = await verificarAbaFacebook();
  if (aba) {
    addLog('Facebook já está aberto e detectado. Clique em "Puxar meus grupos".');
  } else {
    chrome.tabs.create({ url: 'https://www.facebook.com/', active: true });
    addLog('Abrindo uma aba do Facebook para login...');
  }
});

document.getElementById('btnPuxarGrupos').addEventListener('click', async () => {
  const btn = document.getElementById('btnPuxarGrupos');
  buscando = btn.disabled = true;
  btn.textContent = 'Buscando...';

  const encontrados = await lerGruposDaAbaAberta();

  if (encontrados && encontrados.length > 0) {
    gruposCarregados = encontrados;
    await chrome.storage.local.set({ gruposSalvos: gruposCarregados });
    renderizarGrupos();
    fbStatusEl.textContent = 'Facebook: conectado';
    fbStatusEl.className = 'badge ok';
    addLog(`${encontrados.length} grupo(s) importado(s) direto na lista.`);
  } else if (encontrados) {
    addLog('Nenhum grupo encontrado. Abra facebook.com/groups/joins/ na sua aba do Facebook e clique novamente.');
  }

  buscando = btn.disabled = false;
  btn.textContent = 'Puxar meus grupos';
});

document.getElementById('filtroGrupos').addEventListener('input', (e) => {
  renderizarGrupos(e.target.value);
});

document.getElementById('btnMarcarTodos').addEventListener('click', () => {
  gruposCarregados.forEach(g => g.selecionado = true);
  chrome.storage.local.set({ gruposSalvos: gruposCarregados });
  renderizarGrupos(document.getElementById('filtroGrupos').value);
});

document.getElementById('btnLimparSel').addEventListener('click', () => {
  gruposCarregados.forEach(g => g.selecionado = false);
  chrome.storage.local.set({ gruposSalvos: gruposCarregados });
  renderizarGrupos(document.getElementById('filtroGrupos').value);
});

document.getElementById('btnIniciar').addEventListener('click', async () => {
  const selecionados = gruposCarregados.filter(g => g.selecionado).map(g => g.url);
  const mensagem = mensagemEl.value.trim();
  let delayMin = parseInt(document.getElementById('delayMin').value, 10) || 60;
  let delayMax = parseInt(document.getElementById('delayMax').value, 10) || 120;

  if (delayMin < 30) {
    delayMin = 30;
    document.getElementById('delayMin').value = 30;
    addLog('Espera mínima ajustada para 30s (proteção contra flood).');
  }
  if (delayMax < delayMin) {
    delayMax = delayMin + 30;
    document.getElementById('delayMax').value = delayMax;
  }

  if (selecionados.length < 2) {
    addLog('Selecione pelo menos dois grupos diferentes.');
    return;
  }
  if (!mensagem && !imagemSalva) {
    addLog('Digite um texto ou anexe uma imagem para publicar.');
    return;
  }

  await enviarComando({ acao: 'INICIAR_FILA', mensagem, delayMin, delayMax,
    imagemSalva, filaGrupos: selecionados });
});

async function enviarComando(msg) {
  try {
    const resposta = await chrome.runtime.sendMessage(msg);
    if (resposta?.ok) return true;
    addLog(resposta?.motivo || 'Comando não confirmado.');
  } catch (erro) {
    addLog(erro.message);
  }
}

document.getElementById('btnParar').addEventListener('click', () => {
  enviarComando({ acao: 'PARAR_FILA' });
});
