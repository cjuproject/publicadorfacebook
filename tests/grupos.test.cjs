const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const fonte = nome => fs.readFileSync(__dirname + '/../fb-autoposter/' + nome, 'utf8');
const base = 'https://www.facebook.com/groups/';

async function simular(modo) {
  let receber, url, ciclos = 0;
  const removidas = [];
  const progresso = [];
  const evento = { addListener() {}, removeListener() {} };
  const chrome = {
    action: { onClicked: evento }, alarms: { onAlarm: evento },
    storage: { local: { get: async () => ({}) } },
    runtime: { onMessage: { addListener(fn) { receber = fn; } }, async sendMessage(m) { progresso.push(m.progresso); } },
    tabs: {
      onUpdated: evento,
      async query() { url = base + 'joins/'; return [{ id: 42, url }]; },
      async create(op) {
        assert.equal(op.url, base + 'joins/');
        assert.equal(op.active, true);
        assert.equal(op.windowId, 7);
        url = modo === 'login' ? 'https://www.facebook.com/login/' : op.url;
        return { id: 42 };
      },
      async get(id) { assert.equal(id, 42); return { status: 'complete', url, active: modo === 'ativa' }; },
      async remove(id) { removidas.push(id); }
    },
    scripting: { async executeScript({ target, func, args = [] }) {
      assert.equal(target.tabId, 42);
      assert.equal(func.name, 'lerPaginaGrupos');
      if (modo === 'erro') throw Error('falha simulada');
      return [{ result: func(...args) }];
    } }
  };
  let limite = 20, aguardando = 0;
  const painel = { scrollHeight: 2000, clientHeight: 500, scrollTop: 0 };
  const document = {
    scrollingElement: { scrollHeight: 800, clientHeight: 800, scrollTop: 0 },
    querySelector() { return null; },
    querySelectorAll(seletor) {
      if (!seletor.startsWith('a[')) {
        if (['travada','real'].includes(modo)) return [{ innerText: 'Todos os grupos dos quais você participa (78)' }];
        return modo === 'manual' ? [{ innerText: 'All groups you’ve joined (3)' }] : [];
      }
      if (modo === 'real' || modo === 'manual') {
        const n = modo === 'manual' ? 3 : ciclos < 25 ? 20 : ciclos < 30 ? 60 : 78;
        return Array.from({ length: n }, (_, i) => ({
          href: base + (i+1) + '/', innerText: 'privado ' + i, closest: () => null
        }));
      }
      if (modo === 'lotes' || modo === 'travada') {
        if (painel.scrollTop >= painel.scrollHeight - painel.clientHeight && !aguardando) aguardando = ciclos + 8;
        if (modo === 'lotes' && aguardando && ciclos >= aguardando) {
          limite = Math.min(limite + 20, 78);
          painel.scrollHeight = limite * 100;
          aguardando = 0;
        }
        const inicio = Math.floor(painel.scrollTop / 100);
        return Array.from({ length: limite === 20 && !inicio ? 20 : Math.min(5, limite - inicio) }, (_, i) => ({
          href: base + (inicio + i + 1) + '/', innerText: 'Grupo ' + (inicio + i + 1),
          parentElement: painel, closest: () => null
        }));
      }
      if (modo === 'vazia' || ciclos < 3) return [];
      const links = ['feed/', 'joins/', '123/posts/2', 'ABC/?ref=test', 'abc/'];
      if (ciclos >= 6) links.push('123/');
      return links.map(s => ({ href: base + s, innerText: s, closest: () => null }));
    }
  };
  vm.runInNewContext(fonte('background.js'), {
    URL, chrome, document, window: { scrollTo() {} },
    getComputedStyle: () => ({ overflowY: 'auto' }),
    get location() { return new URL(url); },
    setTimeout(fn, ms) { if (ms <= 1000) { ciclos++; queueMicrotask(fn); } }, clearTimeout() {}
  });
  const resposta = await new Promise(resolve => receber({ acao: 'BUSCAR_GRUPOS', buscaId: 1, manual: modo === 'manual' }, { tab: { windowId: 7 } }, resolve));
  assert.deepEqual(removidas, resposta.ok && modo !== 'manual' ? [42] : []);
  assert.doesNotMatch(progresso.join(' '), /privado|facebook/);
  if (modo === 'real') assert.deepEqual(progresso.map(p => p.split(' · ')[0]), ['20 de 78','60 de 78','78 de 78']);
  return resposta;
}

test('78 grupos em lotes lentos de 20, painel interno e cinco linhas após rolar', async () => {
  const r = await simular('lotes');
  assert.deepEqual(Array.from(r.grupos, g => g.url), Array.from({ length: 78 }, (_, i) => base + (i + 1) + '/'));
});
test('não aceita 20 quando a página informa 78 e a paginação trava', async () => {
  const r = await simular('travada');
  assert.equal(r.ok, false);
  assert.match(r.motivo, /20 de 78/);
});

test('lista dinâmica com altura constante, duplicatas e rotas inválidas', async () => {
  const r = await simular();
  assert.deepEqual(Array.from(r.grupos, g => g.url), [base + 'abc/', base + '123/']);
});
test('título observado no Chrome impede aceitar o primeiro lote estável', async () => {
  assert.equal((await simular('real')).grupos.length, 78);
});
test('importação manual respeita o total em inglês e mantém a aba existente', async () => {
  assert.equal((await simular('manual')).grupos.length, 3);
});
test('histórico local preserva linhas, rascunho, fila e falhas de gravação sem enviar comandos', async () => {
  const dados = { mensagem: 'Texto da fila' };
  let aceitar = false, falhar = false, comandos = 0;
  function abrir() {
    const elementos = {};
    const criar = () => ({ value: '', classList: { remove() {} },
      append() {}, replaceChildren() {}, addEventListener(tipo, fn) { this[tipo] = fn; } });
    const document = { createElement: criar, getElementById: id => elementos[id] ??= criar() };
    const chrome = { tabs: { query: async () => [] }, runtime: { onMessage: { addListener() {} }, sendMessage() { comandos++; } },
      storage: { onChanged: { addListener() {} }, local: {
        get: (_, fn) => fn(dados), set: async d => {
          if (falhar) throw Error('quota');
          Object.assign(dados, d);
        }
      } } };
    vm.runInNewContext(fonte('app.js'), { chrome, document, setInterval() {}, confirm: () => aceitar });
    return elementos;
  }
  let e = abrir();
  e.mensagem.value = '  ';
  await e.btnSalvarTexto.click();
  assert.equal(dados.historicoTextos, undefined);
  const texto = '  Primeira linha\n\n<b>Segunda</b>  ';
  e.mensagem.value = texto;
  await e.btnSalvarTexto.click();
  await e.btnSalvarTexto.click();
  assert.equal(dados.historicoTextos.length, 1);
  e = abrir();
  assert.equal(e.previaTexto.textContent, texto);
  e.mensagem.value = 'Rascunho';
  falhar = true;
  await e.btnSalvarTexto.click();
  assert.equal(e.btnSalvarTexto.disabled, false);
  e.btnUsarTexto.click();
  assert.equal(e.mensagem.value, 'Rascunho');
  aceitar = true;
  e.btnUsarTexto.click();
  assert.equal(e.mensagem.value, texto);
  assert.equal(dados.mensagem, 'Texto da fila');
  assert.equal(comandos, 0);
});
for (const modo of ['login', 'erro', 'vazia']) {
  test('encerra busca sem importar em caso de ' + modo, async () => {
    assert.equal((await simular(modo)).ok, false);
  });
}

test('painel mantém cache em falha e restaura seleção após nova busca', async () => {
  const elementos = {};
  const criar = () => ({ value: '', dataset: {}, style: {}, classList: { remove() {} },
    append() {}, replaceChildren() {}, addEventListener(tipo, fn) { this[tipo] = fn; } });
  const document = { createElement: criar, querySelectorAll: () => [],
    getElementById: id => elementos[id] ??= criar() };
  const antigo = [{ nome: 'Teste', url: base + 'ABC/', selecionado: true }];
  let cache = antigo;
  let resposta = { ok: false };
  const chrome = { tabs: { query: async () => [] }, runtime: { onMessage: { addListener() {} }, getManifest: () => ({ version: 'teste' }), sendMessage: async () => resposta },
    storage: { onChanged: { addListener() {} }, local: {
      get: (_, fn) => fn({ gruposSalvos: cache }), set: async d => { cache = d.gruposSalvos; }
    } } };
  let aceitar = false;
  vm.runInNewContext(fonte('app.js'), { chrome, document, setInterval() {}, confirm: () => aceitar });
  const btn = elementos.btnPuxarGrupos;
  await btn.click();
  assert.equal(cache, antigo);
  assert.match(elementos.log.textContent, /Cache mantido: 1/);
  assert.equal(btn.disabled, false);
  resposta = await simular();
  await btn.click();
  assert.equal(cache, antigo);
  aceitar = true;
  document.getElementById('filtroGrupos').value = 'filtro';
  await btn.click();
  assert.equal(elementos.filtroGrupos.value, '');
  assert.match(elementos.log.textContent, /Coleta nova: 2/);
  assert.equal(cache[0].selecionado, true);
  assert.equal(cache[1].selecionado, false);
  assert.match(elementos.contadorGrupos.textContent, /^1 .* de 2$/);
});
