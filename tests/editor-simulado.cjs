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
      'trocarNoPressionar', 'anexoIngles', 'multilinha', 'blocos', 'linkAlterado',
      'palavrasUnidas', 'auxiliar', 'colagemParcial', 'textoExtra', 'linhaPerdida',
      'album', 'albumSemTexto', 'albumParcial', 'albumPerdeFoto', 'albumSemSuporte',
      'grade', 'gradeIncompleta', 'gradeOutra', 'gradeTexto', 'gradeSemContador', 'gradeAlterada']) {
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
        const campo = $('[contenteditable]');
        if (['multilinha','colagemParcial'].includes(modo)) {
          cfg.mensagem = 'Primeira frase\nSegunda frase\n\nTerceira frase\nSite\nexample.org';
          campo.dataset.lexicalEditor = 'true';
          campo.oninput = () => { campo.textContent = cfg.mensagem.replace(/\n/g, ''); };
          campo.onpaste = e => {
            e.preventDefault();
            const texto = e.clipboardData.getData('text/plain');
            campo.innerText = modo === 'colagemParcial' ? texto.slice(0, 15) : texto;
          };
        }
        if (modo === 'palavrasUnidas') cfg.mensagem = 'Uma palavra';
        let tempo = 1000, cliques = 0, incorretos = 0, pressionado = false;
        const data = { now: () => tempo };
        $('#abrir').onclick = () => {
          $('main').hidden = false;
          $('main').setAttribute('role', 'dialog');
        };
        $('main button').onclick = () => incorretos++;
        const grade = modo.startsWith('grade');
        const album = modo.startsWith('album') || grade;
        let arquivos = [], alteracoes = 0;
        if (album) {
          cfg.imagemSalva = [...(grade ? 'abcdef' : 'abc')].map(name => ({ ...cfg.imagemSalva, name }));
          if (modo === 'albumSemTexto') cfg.mensagem = '';
          $('input').multiple = modo !== 'albumSemSuporte';
        }
        $('input').onchange = e => {
          alteracoes++;
          arquivos = Array.from(e.target.files, f => f.name);
          if (grade) {
            $('section').innerHTML = '<div style="display:flex">' +
              '<div style="position:relative"><img width="80" height="80"><button aria-label="Remover foto">x</button></div>'.repeat(5) + '</div>';
            const alvo = modo === 'gradeOutra' ? $('section div div') : $('section div div:last-child');
            if (modo !== 'gradeSemContador' && modo !== 'gradeTexto') {
              alvo.insertAdjacentHTML('beforeend', '<span style="position:absolute;left:20px;top:20px">+ ' +
                (modo === 'gradeIncompleta' ? '1' : '2') + '</span>');
            }
            if (modo === 'gradeTexto') $('main').insertAdjacentHTML('beforeend','<span>+2</span>');
            return;
          }
          if (album) {
            $('section').innerHTML = '<button aria-label="Remover foto">x</button>'.repeat(modo === 'albumParcial' ? 2 : 3);
            return;
          }
          $('section').innerHTML = '<img src="blob:temporaria">';
        };
        const passo = (fn, ms) => {
          tempo += ms;
          if (tempo === 1500) {
            if (modo === 'albumPerdeFoto') $('section button').remove();
            if (modo === 'gradeAlterada') $('section span').remove();
            if (cfg.imagemSalva && !album) $('section').innerHTML = modo === 'semFoto' ? '' :
              '<img alt="prévia"><button aria-label="Editar foto/vídeo"></button><button aria-label="Remover anexo"></button>';
            if (modo === 'cancelada') cfg.filaAtiva = false;
            if (modo === 'cartao') $('section').innerHTML = '<button aria-label="Remover anexo"></button>';
            if (modo === 'anexoIngles') $('section').innerHTML =
              '<button aria-label="Edit photo/video"></button><button aria-label="Remove attachment"></button>';
            if (modo === 'alterado') $('[contenteditable]').innerText = 'Texto diferente';
            if (modo === 'blocos') campo.innerHTML = '<div style="display:inline">Teste</div><div style="display:inline">Link&nbsp;<a>https://example.org</a></div>';
            if (modo === 'auxiliar') campo.innerHTML = '<p>Teste</p><p>Link <a>https://example.org</a><span aria-hidden="true" contenteditable="false" style="position:absolute;left:-10000px">Ajuda</span></p>';
            if (modo === 'linkAlterado') campo.innerHTML = '<p>Teste</p><p>Link <a>https://example.net</a></p>';
            if (modo === 'palavrasUnidas') campo.innerHTML = '<span>Uma</span><span>palavra</span>';
            if (modo === 'textoExtra') campo.innerHTML += '<span aria-hidden="true">Outro texto</span>';
            if (modo === 'linhaPerdida') campo.innerText = 'TesteLink https://example.org';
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
        return { resultado, cliques, incorretos, pressionado, arquivos, alteracoes, textoOk: campo.innerText.trim().replace(/\s+/g,' ') === cfg.mensagem.replace(/\s+/g,' ') };
      }, { modo, publicar });
      console.log(modo, obtido);
      const clicar = ['anexo','texto','imagem','semConfirmacao','anexoIngles','multilinha','blocos','auxiliar','album','albumSemTexto','grade'].includes(modo);
      if (modo === 'grade') {
        assert.equal(obtido.textoOk,true);
        assert.deepEqual(obtido.arquivos,[...'abcdef']);
        assert.equal(obtido.alteracoes,1);
      }
      if (modo.startsWith('album') && modo !== 'albumSemSuporte') {
        assert.deepEqual(obtido.arquivos, ['a','b','c']);
        assert.equal(obtido.alteracoes, 1);
      }
      assert.equal(obtido.incorretos, 0);
      assert.equal(obtido.cliques, Number(clicar));
      assert.equal(obtido.pressionado, clicar || modo.endsWith('NoPressionar'));
      if (clicar) assert.equal(obtido.resultado.estado, modo === 'semConfirmacao' ? 'indeterminada' : 'publicada');
      else assert.ok(obtido.resultado.motivo);
      if (modo === 'colagemParcial') assert.match(obtido.resultado.motivo, /colagem, conteúdo divergente/);
      if (modo === 'linhaPerdida') assert.match(obtido.resultado.motivo, /inserção direta, separadores divergentes/);
      if (modo === 'linkAlterado') assert.doesNotMatch(obtido.resultado.motivo, /example|https/);
    }
  } finally {
    await browser.close();
  }
}
testar().catch(e => { console.error(e); process.exitCode = 1; });
