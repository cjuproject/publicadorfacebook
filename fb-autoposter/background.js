const ALARME_FILA = 'fb_autoposter_turno';
const JOINS = 'https://www.facebook.com/groups/joins/';
const reservados = new Set('feed discover joins notifications create category categories search media files members invites requests suggestions admin manage yourgroups'.split(' '));

function normalizarUrlGrupo(url) {
  try {
    const u = new URL(url);
    if (u.origin !== 'https://www.facebook.com') return '';
    const m = u.pathname.match(/^\/groups\/([a-z0-9._-]+)\/?$/i);
    if (m && !reservados.has(m[1].toLowerCase())) {
      return `https://www.facebook.com/groups/${m[1].toLowerCase()}/`;
    }
  } catch {
    return '';
  }
  return '';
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

  return unicos;
}

async function appendLog(texto) {
  const d = await chrome.storage.local.get(['logsFila']);
  const logs = Array.isArray(d.logsFila) ? d.logsFila.slice(-150) : [];
  logs.push(`[${new Date().toLocaleTimeString('pt-BR')}] ${texto}`);
  await chrome.storage.local.set({ logsFila: logs });
}

function esperarCarregamento(tabId, timeoutMs = 20000) {
  return new Promise((resolve) => {
    const terminar = ok => {
      clearTimeout(timer);
      chrome.tabs.onUpdated.removeListener(onUpdated);
      resolve(ok);
    };
    function onUpdated(id, info) {
      if (id === tabId && info.status === 'complete') terminar(true);
    }
    const timer = setTimeout(() => terminar(false), timeoutMs);
    chrome.tabs.onUpdated.addListener(onUpdated);
    // A navegação pode ter terminado antes do registro do listener.
    chrome.tabs.get(tabId).then(tab => {
      if (tab.status === 'complete' && !tab.pendingUrl) terminar(true);
    }, () => terminar(false));
  });
}

// Executada no contexto isolado da aba temporária.
function lerPaginaGrupos(repetirFim, manual) {
  if (location.origin !== 'https://www.facebook.com' || !/^\/groups\/joins\/?$/.test(location.pathname)
      || document.querySelector('input[type="password"]')) return null;
  const raiz = document.querySelector('main, [role="main"]') || document;
  const links = [];
  const paineis = new Set([document.scrollingElement]);
  const visitados = new Set();
  for (const a of raiz.querySelectorAll('a[href*="/groups/"]')) {
    if (a.closest('nav, [role="navigation"], [role="dialog"]')) continue;
    const nome = a.innerText?.trim().split('\n')[0] || a.getAttribute('aria-label')?.trim();
    if (nome) links.push({ nome, url: a.href });
    // O painel rolável pode ser um descendente de main, envolvendo apenas a lista.
    for (let p = a.parentElement; p && !visitados.has(p); p = p.parentElement) {
      visitados.add(p);
      if (p.clientHeight && p.scrollHeight > p.clientHeight &&
          /auto|scroll|overlay/.test(getComputedStyle(p).overflowY)) paineis.add(p);
    }
  }
  let fim = true;
  const alturas = [];
  for (const p of paineis) {
    const max = Math.max(0, p.scrollHeight - p.clientHeight);
    alturas.push(max);
    if (manual) continue;
    const passo = Math.max(1, Math.floor(p.clientHeight * 0.75));
    if (p.scrollTop < max - 1) {
      fim = false;
      p.scrollTop = Math.min(max, p.scrollTop + passo);
    } else if (repetirFim && max) {
      // Recruza o ponto de paginação em duas leituras separadas.
      p.scrollTop = Math.max(0, max - passo);
    }
  }
  let total = 0;
  for (const h of raiz.querySelectorAll('h1, h2, h3, h4, [role="heading"]')) {
    const m = h.innerText?.trim().replace(/\s+/g, ' ').match(/^(?:(?:todos os )?grupos (?:dos quais|que) voc[eê] participa|seus grupos|(?:all )?groups you(?:'|’)ve joined|your groups)\s*\((\d+)\)$/i);
    if (m) total = Number(m[1]);
  }
  return { links, altura: alturas.join(','), fim, total, oculta: document.hidden,
    carregando: Boolean(raiz.querySelector('[aria-busy="true"], [role="progressbar"]')) };
}

async function buscarGrupos(windowId, manual, buscaId) {
  const abaLista = manual
    ? (await chrome.tabs.query({ windowId, url: 'https://www.facebook.com/groups/joins*' }))
        .find(t => /^\/groups\/joins\/?$/.test(new URL(t.url).pathname))
    : await chrome.tabs.create({ windowId, url: JOINS, active: true });
  if (!abaLista) throw new Error('Abra facebook.com/groups/joins/ e role até o fim antes de importar.');
  const { id } = abaLista;
  const grupos = new Map();
  let esperado = 0;
  let sucesso = false;
  try {
    if (!await esperarCarregamento(id, 25000)) throw new Error('A lista demorou para abrir ou a aba foi fechada.');
    let anterior = '';
    let estavel = 0;
    let ultimoProgresso = '';
    const prazo = Date.now() + 240000;
    for (let i = 0; Date.now() < prazo; i++) {
      const repetirFim = [6, 14, 24, 36].includes(estavel);
      const [res] = await chrome.scripting.executeScript({
        target: { tabId: id }, func: lerPaginaGrupos, args: [repetirFim, manual]
      });
      if (!res?.result) throw new Error('Verifique o login no Facebook e tente novamente.');
      const { links, altura, carregando, fim, total, oculta } = res.result;
      esperado = Math.max(esperado, total);
      for (const link of links) {
        const url = normalizarUrlGrupo(link.url);
        if (url && !grupos.has(url)) grupos.set(url, { url, nome: link.nome });
      }
      const estado = altura + '/' + grupos.size;
      if (carregando || estado !== anterior) estavel = 0;
      else if (fim) estavel++;
      const progresso = `${grupos.size} de ${esperado || 'total desconhecido'} · ${oculta ? 'aba oculta' : 'aba visível'} · ${carregando ? 'carregando' : fim ? 'fim visível' : 'rolando'}`;
      if (buscaId && progresso !== ultimoProgresso) {
        ultimoProgresso = progresso;
        await chrome.runtime.sendMessage({ acao: 'PROGRESSO_GRUPOS', buscaId, progresso }).catch(() => {});
      }
      if (oculta && !manual) estavel = 0;
      if (grupos.size && (esperado ? grupos.size === esperado : fim && estavel >= 22)) {
        sucesso = true;
        return { ok: true, confirmado: Boolean(esperado), grupos: [...grupos.values()], motivo: esperado
          ? `Total do Facebook atingido (${esperado}).`
          : 'Fim estável sem total confirmado. Confira a lista.' };
      }
      if (estavel >= 48 && grupos.size !== esperado) {
        throw new Error('Paginação parou antes de confirmar o total.');
      }
      if (!grupos.size && i >= 39) throw new Error('Nenhum grupo identificado. Confira a sessão do Facebook.');
      anterior = estado;
      await new Promise(resolve => setTimeout(resolve, 500));
    }
    throw new Error('Tempo de coleta esgotado.');
  } catch (erro) {
    throw new Error(`${erro.message} Carregados ${grupos.size} de ${esperado || 'total desconhecido'} grupos.`);
  } finally {
    const aba = await chrome.tabs.get(id).catch(() => null);
    // Em caso de falha a lista fica disponível para concluir a rolagem manualmente.
    if (!manual && sucesso && aba && !aba.pendingUrl && /^https:\/\/www\.facebook\.com\/groups\/joins\/?([?#]|$)/.test(aba.url)) {
      await chrome.tabs.remove(id).catch(() => {});
    }
  }
}

async function publicar(idTurno, destino) {
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const prepararClique = (el) => {
    el.scrollIntoView({ block: 'center', behavior: 'instant' });
    const opts = { bubbles: true, cancelable: true, view: window };
    el.dispatchEvent(new PointerEvent('pointerdown', opts));
    el.dispatchEvent(new MouseEvent('mousedown', opts));
    el.dispatchEvent(new MouseEvent('mouseup', opts));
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
    const rotulos = ['postar', 'publicar', 'post', 'publish'];
    const candidatos = Array.from(dialog.querySelectorAll('[role="button"], button')).filter(el => {
      const rect = el.getBoundingClientRect();
      if (!rect.width || !rect.height || !visivel(el)) return false;
      const aria = (el.getAttribute('aria-label') || '').trim();
      return rotulos.includes((aria || el.innerText || '').trim().toLowerCase());
    });
    if (candidatos.length !== 1) return null;
    const [alvo] = candidatos;
    return alvo.disabled || alvo.closest('[aria-disabled="true"], [inert]') ? null : alvo;
  };

  const cfg = await chrome.storage.local.get(['mensagem','imagemSalva','filaAtiva','execucao']);
  const fotos = cfg.imagemSalva ? [cfg.imagemSalva].flat() : [];
  const destinoCorreto = () => location.origin === 'https://www.facebook.com' &&
    location.pathname.toLowerCase().replace(/\/?$/, '/') === new URL(destino).pathname;
  if (!destinoCorreto() || !cfg.filaAtiva || cfg.execucao !== idTurno) {
    return { motivo: 'Destino ou execução mudou' };
  }
  const visivel = el => el.getClientRects().length > 0 &&
    !el.closest('[hidden], [aria-hidden="true"]') && getComputedStyle(el).visibility !== 'hidden';
  const janelas = () => Array.from(document.querySelectorAll('[role="dialog"]')).filter(visivel);
  const janelasAnteriores = new Set(janelas());
  if ([...janelasAnteriores].some(el => el.matches('[aria-modal="true"]') ||
      el.querySelector('[contenteditable="true"]'))) {
    return { motivo: 'Feche o editor ou a janela modal aberta no grupo.' };
  }
  const abrir = await esperar(() => {
    const candidatos = document.querySelectorAll('[role="button"], button, span');
    for (const el of candidatos) {
      const rotulo = (el.getAttribute('aria-label') || el.innerText || '').trim();
      if (!/^(escreva algo|write something|crie uma publicação|create a post)[.…! ]*$/i.test(rotulo)) continue;
      const botao = el.closest('[role="button"], button') || el;
      if (!botao.closest('[role="dialog"]') && visivel(botao)) return botao;
    }
  }, 20000);
  if (!abrir) return { motivo: 'Campo “Escreva algo…” não encontrado no grupo.' };
  const fila = await chrome.storage.local.get(['filaAtiva','execucao']);
  if (!destinoCorreto() || !fila.filaAtiva || fila.execucao !== idTurno) {
    return { motivo: 'Destino alterado ou fila interrompida antes de abrir o editor.' };
  }
  prepararClique(abrir);
  abrir.click();
  const dialog = await esperar(() => janelas().find(el =>
    !janelasAnteriores.has(el) && el.querySelector('[contenteditable="true"]')), 15000);
  if (!dialog) return { motivo: 'Clique em “Escreva algo…” sem abertura do editor.' };

  // Ao finalizar o upload, o Facebook troca a URL blob por uma imagem remota.
  // "Remover anexo" sozinho também pode pertencer a um cartão de link.
  const previa = () => {
    if (dialog.querySelector('img[src^="blob:"], [aria-label*="Remover foto" i], [aria-label*="Remove photo" i], [aria-label*="Remover imagem" i], [aria-label*="Remove image" i]')) return true;
    const remover = dialog.querySelector('[aria-label="Remover anexo" i], [aria-label="Remove attachment" i]');
    const editar = dialog.querySelector('[aria-label^="Editar foto" i], [aria-label^="Edit photo" i]');
    return Boolean(remover && editar && visivel(remover) && visivel(editar));
  };
  const contarFotos = () => {
    const contar = seletor => Array.from(dialog.querySelectorAll(seletor)).filter(visivel).length;
    const remover = contar('[aria-label^="Remover foto" i], [aria-label^="Remove photo" i], [aria-label^="Remover imagem" i], [aria-label^="Remove image" i]');
    const editar = contar('[aria-label^="Editar foto" i], [aria-label^="Edit photo" i]');
    const anexos = contar('[aria-label="Remover anexo" i], [aria-label="Remove attachment" i]');
    const blobs = contar('img[src^="blob:"]');
    const visiveis = Math.max(remover, blobs, anexos && editar ? Math.max(anexos, editar) : 0);
    if (visiveis < 2 || fotos.length <= 1) return visiveis;
    // A última miniatura representa o conjunto inteiro indicado por +N, inclusive ela.
    // Só aceite o contador sobre a foto, nunca números no texto ou na barra de ações.
    const marcadores = Array.from(dialog.querySelectorAll('span, div, b, strong')).filter(el =>
      !el.childElementCount && !el.closest('[contenteditable]') &&
      /^\+\s*[1-9]\d*$/.test(el.textContent.trim()) && visivel(el));
    if (!marcadores.length) return visiveis;
    const imagens = Array.from(dialog.querySelectorAll('img, [role="img"]')).filter(el =>
      !el.closest('[contenteditable]') && visivel(el) && el.getBoundingClientRect().width >= 40);
    const totais = new Set();
    for (const marcador of marcadores) {
      const r = marcador.getBoundingClientRect();
      const x = r.left + r.width / 2, y = r.top + r.height / 2;
      const foto = imagens.find(el => {
        const box = el.getBoundingClientRect();
        return x >= box.left && x <= box.right && y >= box.top && y <= box.bottom;
      });
      if (!foto) continue;
      for (let bloco = foto.parentElement; bloco && bloco !== dialog; bloco = bloco.parentElement) {
        if (!bloco.contains(marcador)) continue;
        const grade = imagens.filter(im => bloco.contains(im));
        if (grade.length < 2) continue;
        if (grade.length === visiveis && grade.at(-1) === foto) {
          totais.add(grade.length - 1 + Number(marcador.textContent.replace(/\s/g, '')));
        }
        break;
      }
    }
    if (totais.size > 1) return 0;
    return totais.size ? [...totais][0] : visiveis;
  };
  const conferirFotos = () => fotos.length > 1
    ? contarFotos() === fotos.length && !dialog.querySelector('[aria-busy="true"], [role="progressbar"]')
    : Boolean(fotos.length) === previa();
  if (previa() || (fotos.length > 1 && contarFotos())) return { motivo: 'Imagem preexistente' };
  if (fotos.length) {
    const input = await esperar(() => dialog.querySelector(fotos.length > 1 ? 'input[type="file"][multiple]' : 'input[type="file"]'), 6000);
    if (!input && fotos.length > 1) return { motivo: 'Editor sem suporte a várias fotos. Nenhum clique.' };
    if (!input || input.files.length) return { motivo: 'Anexo indisponível' };
    const dt = new DataTransfer();
    for (const {dataUrl, name, type} of fotos) dt.items.add(dataURLtoFile(dataUrl, name, type));
    input.files = dt.files;
    if (input.files.length !== fotos.length) return { motivo: 'Seleção de fotos incompleta' };
    input.dispatchEvent(new Event('change', { bubbles: true }));
    if (!await esperar(conferirFotos, fotos.length > 1 ? 45000 : 12000)) {
      return { motivo: fotos.length > 1 ? `Fotos não confirmadas (${contarFotos()} de ${fotos.length}). Nenhum clique.` : 'Sem prévia da imagem' };
    }
  }

  const editorAtual = () => dialog.querySelector('[contenteditable="true"][data-lexical-editor="true"], [contenteditable="true"][role="textbox"]')
    || dialog.querySelector('[contenteditable="true"]');
  const normalizar = texto => (texto || '').normalize('NFC').replace(/[\u200b\ufeff]/g, '').replace(/\s+/g, ' ').trim();
  const esperado = normalizar(cfg.mensagem);
  let insercao = 'sem texto';
  // Só reconstitui separadores estruturais. Spans e links continuam na mesma linha.
  const lerBlocos = no => {
    if (no.nodeType === 3) return no.nodeValue;
    if (no.nodeType !== 1) return '';
    if (no.tagName === 'BR') return '\n';
    const estilo = getComputedStyle(no);
    if (no.hidden || estilo.display === 'none' || estilo.visibility === 'hidden') return '';
    if (no.matches('[aria-hidden="true"][contenteditable="false"]') &&
        estilo.position === 'absolute' && no.getBoundingClientRect().right < 0) return '';
    const conteudo = Array.from(no.childNodes, lerBlocos).join('');
    return no.matches('p, div, li') ? '\n' + conteudo + '\n' : conteudo;
  };
  const conferirTexto = campo => {
    const lido = normalizar(campo.innerText);
    if (lido === esperado) return '';
    const blocos = campo.childNodes ? normalizar(lerBlocos(campo)) : lido;
    if (esperado && blocos === esperado) return '';
    const tipo = !lido ? 'campo vazio' : lido.replace(/ /g, '') === esperado.replace(/ /g, '')
      ? 'separadores divergentes' : 'conteúdo divergente';
    return `Texto do editor difere da mensagem (${insercao}, ${tipo}, esperado ${esperado.length}, visível ${lido.length}, blocos ${blocos.length}). Nenhum clique.`;
  };
  const editor = await esperar(editorAtual, 8000);
  if (!editor || normalizar(editor.innerText)) return { motivo: 'Editor ausente ou ocupado' };
  if (cfg.mensagem) {
    editor.focus();
    // O Lexical pode concatenar parágrafos quando insertText recebe várias linhas.
    // Entregue texto simples ao manipulador do editor sem acessar o clipboard do sistema.
    let tratado = false;
    if (/[\r\n]/.test(cfg.mensagem) && typeof ClipboardEvent === 'function' && typeof DataTransfer === 'function') {
      const dados = new DataTransfer();
      insercao = 'colagem';
      dados.setData('text/plain', cfg.mensagem);
      tratado = !editor.dispatchEvent(new ClipboardEvent('paste', {
        bubbles: true, cancelable: true, clipboardData: dados
      }));
    }
    if (!tratado && editor.isConnected && editorAtual() === editor && !normalizar(editor.innerText)) {
      if (document.activeElement && document.activeElement !== editor) return { motivo: 'Editor perdeu o foco antes da inserção' };
      insercao = 'inserção direta';
      document.execCommand('insertText', false, cfg.mensagem);
    }
  }

  // O editor pode recriar os elementos ao formatar links ou concluir o upload.
  const validar = () => {
    if (!destinoCorreto()) return 'Grupo alterado antes da postagem';
    if (!dialog.isConnected || !visivel(dialog)) return 'Janela de publicação fechada';
    const campo = editorAtual();
    if (!campo || !campo.isConnected) return 'Editor indisponível após preencher';
    const erroTexto = conferirTexto(campo);
    if (erroTexto) return erroTexto;
    if (!conferirFotos()) return 'Anexo divergente após processamento';
    if (!acharBotaoPostar()) return 'Botão Postar ausente, ambíguo ou desativado';
    return '';
  };
  let motivo;
  let prontoDesde = 0;
  const pronto = await esperar(() => {
    motivo = validar();
    if (motivo) {
      prontoDesde = 0;
      return false;
    }
    prontoDesde ||= Date.now();
    return Date.now() - prontoDesde >= 1000;
  }, 25000);
  const atual = await chrome.storage.local.get(['filaAtiva','execucao']);
  if (!atual.filaAtiva || atual.execucao !== idTurno) return { motivo: 'Cancelada' };
  if (!pronto) return { motivo: motivo || 'Editor ainda em processamento' };
  motivo = validar();
  if (motivo) return { motivo };
  const btn = acharBotaoPostar();
  if (!btn?.isConnected) return { motivo: 'Botão Postar removido antes do clique' };

  const avisos = () => Array.from(document.querySelectorAll('[role="alert"], [role="status"]'),
    el => (el.innerText || '').trim().toLowerCase());
  const anteriores = new Set(avisos());
  prepararClique(btn);
  const ultimaFila = await chrome.storage.local.get(['filaAtiva','execucao']);
  if (!ultimaFila.filaAtiva || ultimaFila.execucao !== idTurno) return { motivo: 'Cancelada' };
  motivo = validar();
  if (motivo || acharBotaoPostar() !== btn) return { motivo: motivo || 'Botão Postar mudou antes do clique' };
  btn.click();
  const estado = await esperar(() => {
    for (const aviso of avisos()) {
      if (anteriores.has(aviso)) continue;
      if (/^(sua publicação está aguardando aprovação|your post is pending approval)[.!]?$/.test(aviso)) return 'pendente';
      if (/^(sua publicação foi publicada|your post was published|your post has been published)[.!]?$/.test(aviso)) return 'publicada';
    }
  }, 10000);
  return estado ? { estado } : { estado: 'indeterminada', motivo: 'Um clique realizado sem confirmação. Confira o grupo antes de repetir.' };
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

const local = chrome.storage.local;
const parada = { filaAtiva: false, executandoTurno: false, proximoPostEm: 0 };

// Serializa apenas transições de estado. Parar continua disponível durante a navegação.
let sequencia = Promise.resolve();
function serializar(fn) {
  const tarefa = sequencia.then(fn);
  sequencia = tarefa.catch(console.error);
  return tarefa;
}

async function parar(statusFila) {
  await local.set({ ...parada, statusFila });
  await chrome.alarms.clear(ALARME_FILA);
  await appendLog(statusFila);
}

async function iniciar(msg) {
  if ((await local.get('filaAtiva')).filaAtiva) return { ok: false, motivo: 'Fila já ativa.' };
  const filaGrupos = deduplicarFilaSemRepetirSequencia(msg.filaGrupos);
  if (filaGrupos.length < 2 || filaGrupos.length !== msg.filaGrupos.length) {
    return { ok: false, motivo: 'Selecione ao menos dois grupos válidos, sem duplicatas.' };
  }
  const mensagem = msg.mensagem?.trim() || '';
  const fotos = msg.imagemSalva ? [msg.imagemSalva].flat() : [];
  if (fotos.some(f => !f?.dataUrl)) return { ok: false, motivo: 'Seleção de fotos inválida.' };
  if (!mensagem && !fotos.length) return { ok: false, motivo: 'Conteúdo vazio.' };
  const delayMin = Math.max(30, parseInt(msg.delayMin, 10) || 60);
  const delayMax = Math.max(delayMin, parseInt(msg.delayMax, 10) || 120);
  await chrome.alarms.clear(ALARME_FILA);
  await local.set({
    ...parada, filaAtiva: true, execucao: crypto.randomUUID(), indiceAtual: 0,
    filaGrupos, mensagem, imagemSalva: msg.imagemSalva || null, delayMin, delayMax,
    resultados: [], gruposPostados: [], logsFila: [], statusFila: 'Iniciando'
  });
  solicitarTurno();
  return { ok: true };
}

function solicitarTurno() {
  serializar(async () => {
    const d = await local.get(['filaAtiva','execucao','executandoTurno','indiceAtual','filaGrupos','proximoPostEm']);
    if (!d.filaAtiva || d.executandoTurno || d.proximoPostEm > Date.now()) return;
    const destino = d.filaGrupos[d.indiceAtual];
    await local.set({ executandoTurno: true, proximoPostEm: 0, statusFila: 'Preparando publicação' });
    await appendLog('Abrindo ' + destino);
    executar(d.execucao, destino);
  }).catch(() => serializar(() => parar('Erro ao iniciar turno. Revise a fila.')));
}

async function executar(execucao, destino) {
  let resultado = { estado: 'falha' };
  let tabId, documento, urlInicial, janela;
  let navegou = false, observando = false;
  const observar = (id, info) => {
    if (id === tabId && (info.url || info.status === 'loading' || info.pinned)) navegou = true;
  };
  try {
    // Cada tentativa possui sua própria aba. Nunca reutilizar uma aba deixada para conferência.
    const criada = await chrome.tabs.create({ url: destino, active: false });
    tabId = criada.id;
    janela = criada.windowId;
    if (!await esperarCarregamento(tabId)) {
      const tab = await chrome.tabs.get(tabId);
      if (tab.pendingUrl || normalizarUrlGrupo(tab.url) !== destino) {
        throw new Error('Tempo esgotado sem chegar ao grupo selecionado');
      }
      // O editor pode estar pronto mesmo com recursos da página ainda carregando.
    }
    chrome.tabs.onUpdated.addListener(observar);
    observando = true;
    const inicial = await chrome.tabs.get(tabId);
    urlInicial = inicial.url;
    if (inicial.pendingUrl || normalizarUrlGrupo(urlInicial) !== destino) throw new Error('Destino alterado antes da publicação');
    resultado = { estado: 'indeterminada' };
    const [inj] = await chrome.scripting.executeScript({
      target: { tabId }, func: publicar, args: [execucao, destino]
    });
    if (inj?.result) resultado = { estado: 'falha', ...inj.result };
    documento = inj?.documentId;
  } catch (erro) {
    resultado.motivo = erro.message;
  }
  try {
    const confirmado = await serializar(async () => {
      const d = await local.get(['filaAtiva','execucao','resultados','filaGrupos','indiceAtual','delayMin','delayMax']);
      if (!d.filaAtiva || d.execucao !== execucao || d.filaGrupos[d.indiceAtual] !== destino) return false;
      try {
        await finalizar(d, destino, resultado);
        return resultado.estado === 'publicada';
      } catch (erro) {
        await parar('Fila interrompida. Confira o último envio. ' + erro.message);
        return false;
      }
    });
    // O resultado e o próximo turno já estão salvos. Nunca repetir um envio por erro de limpeza.
    try {
      if (!confirmado || !documento || navegou) return;
      await new Promise(resolve => setTimeout(resolve, 3000));
      if (navegou) return;
      const [atual] = await chrome.scripting.executeScript({
        target: { tabId, documentIds: [documento] }, func: () => location.href
      });
      const fila = await local.get(['execucao', 'statusFila','filaAtiva']);
      if (fila.execucao !== execucao || (!fila.filaAtiva && fila.statusFila !== 'Finalizada')) return;
      const aba = await chrome.tabs.get(tabId);
      if (navegou || aba.pinned || aba.pendingUrl || aba.status !== 'complete' ||
          aba.windowId !== janela || aba.url !== urlInicial || atual?.result !== urlInicial ||
          atual.documentId !== documento || atual.frameId !== 0) return;
      await chrome.tabs.remove(tabId);
    } catch {
      await serializar(async () => {
        if ((await local.get('execucao')).execucao === execucao) {
          await appendLog('Publicação confirmada. Não foi possível fechar a aba automaticamente. Sem reenvio.');
        }
      }).catch(() => {});
    }
  } finally {
    if (observando) chrome.tabs.onUpdated.removeListener(observar);
  }
}

async function finalizar(d, destino, resultado) {
  const resultados = [...d.resultados, { destino, ...resultado }];
  const gruposPostados = resultados.filter(r => r.estado === 'publicada').map(r => r.destino);
  const indiceAtual = d.indiceAtual + 1;
  const dados = { resultados, gruposPostados, indiceAtual, executandoTurno: false };
  await appendLog(`${destino} — ${resultado.estado} ${resultado.motivo || ''}`);
  if (indiceAtual >= d.filaGrupos.length) {
    const resumo = ['publicada','pendente','falha','indeterminada']
      .map(e => e + ': ' + resultados.filter(r => r.estado === e).length).join(' / ');
    await local.set({ ...dados, ...parada, statusFila: 'Finalizada' });
    await appendLog(resumo);
    return;
  }
  const segundos = d.delayMin + Math.floor(Math.random() * (d.delayMax - d.delayMin + 1));
  const proximoPostEm = Date.now() + segundos * 1000;
  await local.set({ ...dados, proximoPostEm, statusFila: 'Aguardando' });
  await chrome.alarms.create(ALARME_FILA, { when: proximoPostEm });
}

chrome.alarms.onAlarm.addListener(alarm => {
  if (alarm.name === ALARME_FILA) solicitarTurno();
});

chrome.runtime.onMessage.addListener((msg, sender, responder) => {
  if (msg?.acao === 'BUSCAR_GRUPOS') {
    buscarGrupos(sender.tab?.windowId, Boolean(msg.manual), msg.buscaId).then(responder, erro => responder({ ok: false, motivo: erro.message }));
    return true;
  }
  if (!['INICIAR_FILA','PARAR_FILA','ALTERAR_IMAGEM'].includes(msg?.acao)) return;
  serializar(async () => {
    if (msg.acao === 'ALTERAR_IMAGEM') {
      if ((await local.get('filaAtiva')).filaAtiva) return { ok: false, motivo: 'Fila ativa.' };
      await local.set({ imagemSalva: msg.imagemSalva });
      return { ok: true };
    }
    if (msg.acao === 'INICIAR_FILA') return iniciar(msg);
    await parar('Parada pelo usuário. Confira qualquer envio em andamento.');
    return { ok: true };
  }).then(responder, erro => responder({ ok: false, motivo: erro.message }));
  return true;
});

// O worker MV3 pode ser recriado entre alarmes ou durante uma publicação.
serializar(async () => {
  const d = await local.get(['filaAtiva','execucao','executandoTurno','proximoPostEm']);
  if (!d.filaAtiva) return;
  if (!d.execucao || d.executandoTurno || !d.proximoPostEm) {
    await parar('Interrompida. Confira o último grupo antes de reiniciar.');
  } else if (d.proximoPostEm <= Date.now()) {
    solicitarTurno();
  } else {
    await chrome.alarms.create(ALARME_FILA, { when: d.proximoPostEm });
  }
});
