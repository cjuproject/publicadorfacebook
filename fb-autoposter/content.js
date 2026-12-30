(async function () {
  const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

  function registrarLog(texto) {
    chrome.runtime.sendMessage({ acao: 'LOG_FILA', texto }).catch(() => {});
  }

  function dispararCliqueReal(el) {
    if (!el) return;
    el.scrollIntoView({ block: 'center', behavior: 'instant' });
    const opts = { bubbles: true, cancelable: true, view: window };
    el.dispatchEvent(new PointerEvent('pointerdown', opts));
    el.dispatchEvent(new MouseEvent('mousedown', opts));
    el.dispatchEvent(new MouseEvent('mouseup', opts));
    el.click();
  }

  function dataURLtoFile(dataurl, filename, mimeType) {
    const arr = dataurl.split(',');
    const bstr = atob(arr[1]);
    let n = bstr.length;
    const u8arr = new Uint8Array(n);
    while (n--) u8arr[n] = bstr.charCodeAt(n);
    return new File([u8arr], filename, { type: mimeType });
  }

  async function esperar(fn, timeoutMs = 15000) {
    const ini = Date.now();
    while (Date.now() - ini < timeoutMs) {
      const r = fn();
      if (r) return r;
      await sleep(500);
    }
    return null;
  }

  function acharBotaoPostar() {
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
  }

  const data = await chrome.storage.local.get([
    'filaAtiva', 'filaGrupos', 'indiceAtual', 'mensagem', 'delayMin', 'delayMax', 'imagemSalva'
  ]);

  if (!data.filaAtiva || !Array.isArray(data.filaGrupos) || data.indiceAtual >= data.filaGrupos.length) {
    return;
  }

  // Evita rodar duas vezes no mesmo carregamento
  if (window.__fbAutoPosterRodando) return;
  window.__fbAutoPosterRodando = true;

  const grupoAtual = data.filaGrupos[data.indiceAtual];
  registrarLog(`Grupo ${(data.indiceAtual || 0) + 1}/${data.filaGrupos.length}: abrindo composer...`);

  const botaoAbrir = await esperar(() => {
    const els = Array.from(document.querySelectorAll('span, div[role="button"]'));
    return els.find(el => {
      const txt = (el.innerText || '').toLowerCase();
      return txt.includes('escreva algo') || txt.includes('write something') || txt.includes('crie uma publicação');
    });
  }, 15000);

  let postou = false;

  if (botaoAbrir) {
    dispararCliqueReal(botaoAbrir);

    const dialog = await esperar(() => document.querySelector('div[role="dialog"]'), 10000);
    if (dialog) {
      if (data.imagemSalva && data.imagemSalva.dataUrl) {
        const fileInput = await esperar(() => dialog.querySelector('input[type="file"]'), 6000);
        if (fileInput) {
          const file = dataURLtoFile(data.imagemSalva.dataUrl, data.imagemSalva.name, data.imagemSalva.type);
          const dt = new DataTransfer();
          dt.items.add(file);
          fileInput.files = dt.files;
          fileInput.dispatchEvent(new Event('change', { bubbles: true }));
          await sleep(4500);
        }
      }

      if (data.mensagem) {
        const editor = await esperar(() => dialog.querySelector('div[contenteditable="true"]'), 8000);
        if (editor) {
          dispararCliqueReal(editor);
          editor.focus();
          if (!(editor.innerText || '').trim()) {
            document.execCommand('insertText', false, data.mensagem);
            editor.dispatchEvent(new InputEvent('input', { bubbles: true, data: data.mensagem }));
          }
          await sleep(2000);
        }
      }

      // Loop de clique em Postar até o modal fechar (até 6 tentativas)
      for (let tentativa = 1; tentativa <= 6; tentativa++) {
        const btnPostar = await esperar(acharBotaoPostar, 5000);
        if (!btnPostar) {
          registrarLog(`Tentativa ${tentativa}: botão Postar ainda desabilitado/ausente.`);
          await sleep(1500);
          continue;
        }

        dispararCliqueReal(btnPostar);
        registrarLog(`Clicou em Postar (tentativa ${tentativa})...`);

        // Espera até 8s para ver se o modal fecha
        let fechou = false;
        const t0 = Date.now();
        while (Date.now() - t0 < 8000) {
          if (!document.querySelector('div[role="dialog"]')) {
            fechou = true;
            break;
          }
          await sleep(500);
        }

        if (fechou) {
          postou = true;
          registrarLog('Publicado com sucesso (modal fechado).');
          break;
        }
      }

      if (!postou) {
        registrarLog('Aviso: modal não fechou (pode exigir aprovação, captcha ou revisão). Pulando após espera.');
      }
    } else {
      registrarLog('Aviso: modal de postagem não abriu.');
    }
  } else {
    registrarLog('Aviso: campo "Escreva algo" não encontrado neste grupo.');
  }

  const min = (data.delayMin || 60) * 1000;
  const max = (data.delayMax || 120) * 1000;
  const espera = postou
    ? Math.floor(Math.random() * (max - min + 1)) + min
    : Math.min(min, 15000);

  registrarLog(`Aguardando ${Math.round(espera / 1000)}s para o próximo grupo...`);
  await sleep(espera);

  const check = await chrome.storage.local.get(['filaAtiva']);
  if (!check.filaAtiva) return;

  chrome.runtime.sendMessage({ acao: 'AVANCAR_FILA', grupoAtual });
})();