const LIMITE_CARACTERES = 63206;
let gruposCarregados = [];
let buscando = false;
let lendoImagem = false;
let imagemSalva = null;
let historico = [];
let historicoPronto = false;
let salvandoTexto = false;
const seletorTexto = document.getElementById('historicoTextos');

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
  document.getElementById('btnSalvarTexto').disabled = !historicoPronto || salvandoTexto;
  document.getElementById('btnUsarTexto').disabled = !historico.length || estadoFilaLocal.filaAtiva || salvandoTexto;
  for (const id of ['btnIniciar','imagemInput','btnRemoverImg','btnPuxarGrupos','btnImportarAba','mensagem','delayMin','delayMax']) {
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
  const total = gruposCarregados.filter(g => g.selecionado).length;
  contadorEl.textContent = `${total} selecionado(s) de ${gruposCarregados.length}`;
}

function atualizarPreviewImagem() {
  const preview = document.getElementById('imgPreview');
  const galeria = document.getElementById('imgThumb');
  galeria.replaceChildren();
  if (imagemSalva?.length) {
    for (const foto of imagemSalva) {
      const miniatura = document.createElement('img');
      miniatura.src = foto.dataUrl;
      miniatura.alt = miniatura.title = foto.name;
      galeria.append(miniatura);
    }
    document.getElementById('imgName').textContent = imagemSalva.length === 1 ? imagemSalva[0].name : imagemSalva.length + ' fotos';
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
  const abasFB = await chrome.tabs.query({ currentWindow: true, url: '*://*.facebook.com/*' });
  if (abasFB.length > 0) {
    fbStatusEl.textContent = 'Facebook: aba aberta';
    fbStatusEl.className = 'badge ok';
    return abasFB[0];
  } else {
    fbStatusEl.textContent = 'Facebook: sem aba aberta';
    fbStatusEl.className = 'badge err';
    return null;
  }
}

function mostrarTexto() {
  document.getElementById('previaTexto').textContent =
    historico[seletorTexto.value]?.texto ?? 'Nenhum texto salvo.';
}

function listarTextos(itens) {
  historico = Array.isArray(itens) ? itens : [];
  seletorTexto.replaceChildren();
  historico.forEach(({ texto, data }, i) => {
    const opcao = document.createElement('option');
    opcao.value = String(i);
    opcao.textContent = new Date(data).toLocaleString('pt-BR') + ' — ' + texto.trim().slice(0, 70);
    seletorTexto.append(opcao);
  });
  seletorTexto.value = '0';
  mostrarTexto();
}

seletorTexto.addEventListener('change', mostrarTexto);
document.getElementById('btnSalvarTexto').addEventListener('click', async () => {
  const texto = mensagemEl.value;
  if (!texto.trim()) return addLog('Digite um texto antes de salvar.');
  if (!historicoPronto || salvandoTexto) return;
  salvandoTexto = true;
  atualizarPainelFila();
  try {
    const historicoTextos = [{ texto, data: Date.now() }, ...historico.filter(h => h.texto !== texto)];
    await chrome.storage.local.set({ historicoTextos });
    listarTextos(historicoTextos);
    addLog('Texto salvo no histórico local.');
  } catch (erro) {
    addLog('Não foi possível salvar o texto. ' + erro.message);
  } finally {
    salvandoTexto = false;
    atualizarPainelFila();
  }
});

document.getElementById('btnUsarTexto').addEventListener('click', () => {
  const item = historico[seletorTexto.value];
  if (!item || estadoFilaLocal.filaAtiva || item.texto === mensagemEl.value) return;
  if (mensagemEl.value && !confirm('Substituir o texto atual? Cancele para salvar o rascunho primeiro.')) return;
  mensagemEl.value = item.texto;
  atualizarContadorCaracteres();
});

setInterval(atualizarPainelFila, 1000);

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local') return;
  if (changes.historicoTextos) listarTextos(changes.historicoTextos.newValue);
  for (const k of ['filaAtiva', 'proximoPostEm', 'indiceAtual', 'filaGrupos', 'statusFila']) {
    if (changes[k]) estadoFilaLocal[k] = changes[k].newValue;
  }
  if (changes.logsFila) renderizarLogs(changes.logsFila.newValue);
  atualizarPainelFila();
});

chrome.storage.local.get([
  'historicoTextos', 'gruposSalvos', 'mensagem', 'delayMin', 'delayMax', 'imagemSalva',
  'filaAtiva', 'proximoPostEm', 'indiceAtual', 'filaGrupos', 'statusFila', 'logsFila'
], (data) => {
  if (chrome.runtime.lastError) return addLog(chrome.runtime.lastError.message);
  listarTextos(data.historicoTextos);
  historicoPronto = true;
  if (data.mensagem && !mensagemEl.value) mensagemEl.value = data.mensagem;
  if (data.delayMin) document.getElementById('delayMin').value = data.delayMin;
  if (data.delayMax) document.getElementById('delayMax').value = data.delayMax;
  if (data.imagemSalva) {
    imagemSalva = [data.imagemSalva].flat();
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

function lerFoto(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve({ name: file.name, type: file.type, dataUrl: reader.result });
    reader.onerror = reader.onabort = () => reject(new Error('Falha ao ler uma das fotos.'));
    reader.readAsDataURL(file);
  });
}

document.getElementById('imagemInput').addEventListener('change', async (e) => {
  const arquivos = Array.from(e.target.files);
  if (!arquivos.length) return;
  e.target.value = '';
  lendoImagem = true;
  atualizarPainelFila();
  try {
    if (arquivos.some(f => !f.size || f.size > 4 * 1024 * 1024 || !/^image\/(png|jpeg|webp)$/.test(f.type))) {
      throw new Error('Selecione apenas PNG, JPEG ou WebP de até 4 MB cada.');
    }
    const fotos = await Promise.all(arquivos.map(lerFoto));
    if (!await enviarComando({ acao: 'ALTERAR_IMAGEM', imagemSalva: fotos })) {
      throw new Error('Não foi possível salvar todas as fotos.');
    }
    imagemSalva = fotos;
    atualizarPreviewImagem();
    addLog(fotos.length + ' foto(s) na mesma publicação por grupo.');
  } catch (erro) {
    addLog(erro.message + ' Seleção anterior mantida.');
  } finally {
    lendoImagem = false;
    atualizarPainelFila();
  }
});

document.getElementById('btnRemoverImg').addEventListener('click', async () => {
  if (!await enviarComando({ acao: 'ALTERAR_IMAGEM', imagemSalva: null })) return;
  imagemSalva = null;
  atualizarPreviewImagem();
  addLog('Fotos removidas.');
});

document.getElementById('btnConectarFB').addEventListener('click', async () => {
  const aba = await verificarAbaFacebook();
  if (aba) {
    await chrome.tabs.update(aba.id, { active: true });
  } else {
    chrome.tabs.create({ url: 'https://www.facebook.com/', active: true });
    addLog('Abrindo uma aba do Facebook para login...');
  }
});

let buscaId;
chrome.runtime.onMessage.addListener(msg => {
  if (buscando && msg.acao === 'PROGRESSO_GRUPOS' && msg.buscaId === buscaId) addLog(msg.progresso);
});
document.getElementById('btnPuxarGrupos').addEventListener('click', () => importarGrupos(false));
document.getElementById('btnImportarAba').addEventListener('click', () => importarGrupos(true));

async function importarGrupos(manual) {
  const btn = document.getElementById('btnPuxarGrupos');
  buscando = btn.disabled = true;
  btn.textContent = 'Buscando...';

  atualizarPainelFila();
  buscaId = Date.now();
  const anterior = gruposCarregados.length;
  addLog(`v${chrome.runtime.getManifest().version} · Cache anterior: ${anterior}. ` +
    (manual ? 'Lendo a lista aberta.' : 'Mantenha a aba de grupos visível durante a rolagem automática.'));
  try {
    const resposta = await chrome.runtime.sendMessage({ acao: 'BUSCAR_GRUPOS', manual, buscaId });
    if (!resposta?.ok) throw new Error(resposta?.motivo || 'Busca interrompida.');
    addLog(`Coleta nova: ${resposta.grupos.length}. ${resposta.motivo}`);
    const aviso = resposta.confirmado === false ? 'O total do Facebook não foi reconhecido. A lista pode estar incompleta.'
      : resposta.grupos.length < anterior ? 'A coleta tem menos grupos que a lista salva.' : '';
    if (aviso && !confirm(`${aviso} Usar os ${resposta.grupos.length} grupos coletados no lugar dos ${anterior} anteriores?`)) {
      throw new Error('Substituição cancelada.');
    }
    const selecoes = new Set(gruposCarregados.filter(g => g.selecionado).map(g => g.url.toLowerCase()));
    const gruposSalvos = resposta.grupos.map(g => ({ ...g, selecionado: selecoes.has(g.url) }));
    await chrome.storage.local.set({ gruposSalvos });
    gruposCarregados = gruposSalvos;
    document.getElementById('filtroGrupos').value = '';
    renderizarGrupos();
    fbStatusEl.textContent = resposta.confirmado ? 'Facebook: total conferido' : 'Facebook: total não confirmado';
    fbStatusEl.className = 'badge ok';
    addLog(gruposSalvos.length + ' grupo(s) importado(s).');
  } catch (erro) {
    fbStatusEl.textContent = 'Facebook: busca incompleta';
    fbStatusEl.className = 'badge err';
    addLog(erro.message + ` Cache mantido: ${anterior}. Role até o fim em facebook.com/groups/joins/ e clique em “Importar da aba aberta”.`);
  } finally {
    buscando = false;
    btn.textContent = 'Puxar meus grupos';
    atualizarPainelFila();
  }
}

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
