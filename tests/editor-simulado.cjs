// Execução opcional com Playwright e perfil descartável. Nenhuma navegação externa.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const codigo = fs.readFileSync(require.resolve('../fb-autoposter/background.js'), 'utf8');
const publicar = codigo.slice(codigo.indexOf('async function publicar('), codigo.indexOf('chrome.action'));

async function testar() {
  const browser = await chromium.launch({
    channel: process.env.CHROME_CHANNEL || undefined, headless: true,
    args: ['--disable-background-networking']
  });
  try {
    const ctx = await browser.newContext({ offline: true, serviceWorkers: 'block' });
    await ctx.route('**/*', r => r.abort());
    const page = await ctx.newPage();
    for (const modo of ['anexo', 'texto', 'imagem', 'cancelada', 'alterado', 'semFoto',
      'destino', 'desabilitado', 'ambiguo', 'semConfirmacao', 'cartao', 'cancelarNoPressionar',
      'trocarNoPressionar', 'anexoIngles']) {
      await page.setContent(`<button id="abrir">Escreva algo...</button>
        <main hidden><div role="dialog"><h2>Criar post</h2></div>
        <button aria-label="Postar anonimamente">Postar</button>
        <div role="textbox" contenteditable="true"></div>
        <input type="file" accept="image/*"><section></section>
        <div id="final" role="button" aria-label="Postar">Postar</div></main>
        <aside role="status"></aside>`);
      const obtido = await page.evaluate(async ({ modo, publicar }) => {
        const $ = s => document.querySelector(s);
        const destino = new URL('https://www.facebook.com/groups/123/');
        const cfg = { filaAtiva: true, execucao: 'x',
          mensagem: modo === 'imagem' ? '' : 'Teste\nLink https://example.org',
          imagemSalva: modo === 'texto' ? null : { name: 'foto.png', type: 'image/png',
            dataUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=' } };
        const chrome = { storage: { local: { get: async () => ({ ...cfg }) } } };
        let tempo = 1000, cliques = 0, incorretos = 0, pressionado = false;
        const data = { now: () => tempo };
        $('#abrir').onclick = () => {
          $('main').hidden = false;
          $('main').setAttribute('role', 'dialog');
        };
        $('main button').onclick = () => incorretos++;
        $('input').onchange = () => {
          $('section').innerHTML = '<img src="blob:temporaria">';
        };
        const passo = (fn, ms) => {
          tempo += ms;
          if (tempo === 1500) {
            if (cfg.imagemSalva) $('section').innerHTML = modo === 'semFoto' ? '' :
              '<img alt="prévia"><button aria-label="Editar foto/vídeo"></button><button aria-label="Remover anexo"></button>';
            if (modo === 'cancelada') cfg.filaAtiva = false;
            if (modo === 'cartao') $('section').innerHTML = '<button aria-label="Remover anexo"></button>';
            if (modo === 'anexoIngles') $('section').innerHTML =
              '<button aria-label="Edit photo/video"></button><button aria-label="Remove attachment"></button>';
            if (modo === 'alterado') $('[contenteditable]').innerText = 'Texto diferente';
            if (modo === 'destino') destino.pathname = '/groups/456/';
            if (modo === 'desabilitado') $('#final').setAttribute('aria-disabled', 'true');
            if (modo === 'ambiguo') $('main').append($('#final').cloneNode(true));
          }
          queueMicrotask(fn);
        };
        $('#final').onpointerdown = () => {
          pressionado = true;
          if (modo === 'cancelarNoPressionar') cfg.filaAtiva = false;
          if (modo === 'trocarNoPressionar') $('#final').replaceWith($('#final').cloneNode(true));
        };
        $('#final').onclick = () => {
          cliques++;
          if (modo !== 'semConfirmacao') $('aside').innerText = 'Sua publicação foi publicada';
        };
        const executar = new Function('chrome', 'location', 'Date', 'setTimeout',
          publicar + ';return publicar("x",location.href)');
        const resultado = await executar(chrome, destino, data, passo);
        return { resultado, cliques, incorretos, pressionado };
      }, { modo, publicar });
      console.log(modo, obtido);
      const clicar = ['anexo','texto','imagem','semConfirmacao','anexoIngles'].includes(modo);
      assert.equal(obtido.incorretos, 0);
      assert.equal(obtido.cliques, Number(clicar));
      assert.equal(obtido.pressionado, clicar || modo.endsWith('NoPressionar'));
      if (clicar) assert.equal(obtido.resultado.estado, modo === 'semConfirmacao' ? 'indeterminada' : 'publicada');
      else assert.ok(obtido.resultado.motivo);
    }
  } finally {
    await browser.close();
  }
}
testar().catch(e => { console.error(e); process.exitCode = 1; });
