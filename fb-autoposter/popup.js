document.addEventListener('DOMContentLoaded', () => {
  const statusEl = document.getElementById('status');

  // Carrega dados salvos
  chrome.storage.local.get(['grupos', 'mensagem', 'delay'], (data) => {
    if (data.grupos) document.getElementById('grupos').value = data.grupos;
    if (data.mensagem) document.getElementById('mensagem').value = data.mensagem;
    if (data.delay) document.getElementById('delay').value = data.delay;
  });

  // Botão Login Google (usa a API nativa da extensão)
  document.getElementById('btnGoogle').addEventListener('click', () => {
    // Para produção, configure o oauth2 client_id no manifest.json
    chrome.identity.getAuthToken({ interactive: true }, (token) => {
      if (chrome.runtime.lastError || !token) {
        statusEl.textContent = 'Configure o OAuth2 Client ID no manifest para login real.';
        return;
      }
      statusEl.textContent = 'Logado com Google!';
    });
  });

  // Iniciar fila
  document.getElementById('btnIniciar').addEventListener('click', async () => {
    const gruposRaw = document.getElementById('grupos').value.trim();
    const mensagem = document.getElementById('mensagem').value.trim();
    const delay = parseInt(document.getElementById('delay').value, 10) || 45;

    if (!gruposRaw || !mensagem) {
      statusEl.textContent = 'Preencha os grupos e a mensagem.';
      return;
    }

    const listaGrupos = gruposRaw.split('\n').map(g => g.trim()).filter(Boolean);

    // Salva no storage da extensão
    await chrome.storage.local.set({
      grupos: gruposRaw,
      mensagem: mensagem,
      delay: delay,
      filaAtiva: true,
      filaGrupos: listaGrupos,
      indiceAtual: 0
    });

    statusEl.textContent = `Iniciando... (${listaGrupos.length} grupos)`;

    // Redireciona a aba atual para o primeiro grupo
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab) {
      chrome.tabs.update(tab.id, { url: listaGrupos[0] });
    }
  });

  // Parar fila
  document.getElementById('btnParar').addEventListener('click', async () => {
    await chrome.storage.local.set({ filaAtiva: false });
    statusEl.textContent = 'Publicações interrompidas.';
  });
});