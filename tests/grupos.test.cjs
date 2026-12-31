const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const fonte = nome => fs.readFileSync(__dirname + '/../fb-autoposter/' + nome, 'utf8');
const base = 'https://www.facebook.com/groups/';

async function simular(modo) {
  let receber, url, ciclos = 0;
  const removidas = [];
  const evento = { addListener() {}, removeListener() {} };
  const chrome = {
    action: { onClicked: evento }, alarms: { onAlarm: evento },
    storage: { local: { get: async () => ({}) } },
    runtime: { onMessage: { addListener(fn) { receber = fn; } } },
    tabs: {
      onUpdated: evento,
      async create(op) {
        assert.equal(op.url, base + 'joins/');
        assert.equal(op.active, false);
        assert.equal(op.windowId, 7);
        url = modo === 'login' ? 'https://www.facebook.com/login/' : op.url;
        return { id: 42 };
      },
      async get(id) { assert.equal(id, 42); return { status: 'complete', url, active: modo === 'ativa' }; },
      async remove(id) { removidas.push(id); }
    },
    scripting: { async executeScript({ target, func }) {
      assert.equal(target.tabId, 42);
      assert.equal(func.name, 'lerPaginaGrupos');
      if (modo === 'erro') throw Error('falha simulada');
      return [{ result: func() }];
    } }
  };
  const document = {
    scrollingElement: { scrollHeight: 800 },
    querySelector() { return null; },
    querySelectorAll() {
      if (modo === 'vazia' || ciclos < 3) return [];
      const links = ['feed/', 'joins/', '123/posts/2', 'ABC/?ref=test', 'abc/'];
      if (ciclos >= 6) links.push('123/');
      return links.map(s => ({ href: base + s, innerText: s, closest: () => null }));
    }
  };
  vm.runInNewContext(fonte('background.js'), {
    URL, chrome, document, window: { scrollTo() { ciclos++; } },
    get location() { return new URL(url); },
    setTimeout(fn, ms) { if (ms === 1000) queueMicrotask(fn); }, clearTimeout() {}
  });
  const resposta = await new Promise(resolve => receber({ acao: 'BUSCAR_GRUPOS' }, { tab: { windowId: 7 } }, resolve));
  assert.deepEqual(removidas, modo === 'ativa' ? [] : [42]);
  return resposta;
}

test('lista dinâmica com altura constante, duplicatas e rotas inválidas', async () => {
  const r = await simular();
  assert.deepEqual(Array.from(r.grupos, g => g.url), [base + 'abc/', base + '123/']);
});
test('preserva aba assumida pelo usuário', async () => assert.ok((await simular('ativa')).ok));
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
  const chrome = { tabs: { query: async () => [] }, runtime: { sendMessage: async () => resposta },
    storage: { onChanged: { addListener() {} }, local: {
      get: (_, fn) => fn({ gruposSalvos: cache }), set: async d => { cache = d.gruposSalvos; }
    } } };
  vm.runInNewContext(fonte('app.js'), { chrome, document, setInterval() {} });
  const btn = elementos.btnPuxarGrupos;
  await btn.click();
  assert.equal(cache, antigo);
  assert.equal(btn.disabled, false);
  resposta = await simular();
  await btn.click();
  assert.equal(cache[0].selecionado, true);
  assert.equal(cache[1].selecionado, false);
  assert.match(elementos.contadorGrupos.textContent, /^1 .* de 2$/);
});
