const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const codigo = fs.readFileSync(require.resolve('../fb-autoposter/background.js'), 'utf8');
const a = 'https://www.facebook.com/groups/a/';
const b = 'https://www.facebook.com/groups/b/';

async function ambiente(dados = {}) {
  const alarmes = [];
  const evento = { addListener() {} };
  const ctx = vm.createContext({ URL, crypto, console, setTimeout, clearTimeout, chrome: {
    action: { onClicked: evento }, runtime: { onMessage: evento },
    alarms: { onAlarm: evento, clear() {}, create(_, config) { alarmes.push(config.when); } },
    storage: { local: {
      get: async () => ({ ...dados }),
      set: async novos => Object.assign(dados, novos)
    } }
  } });
  vm.runInContext(codigo, ctx);
  await vm.runInContext('sequencia', ctx);
  return { ctx, dados, alarmes };
}

test('normaliza destino e rejeita duplicatas, outros domínios e rotas internas', async () => {
  const {ctx} = await ambiente();
  assert.deepEqual([...ctx.deduplicarFilaSemRepetirSequencia([a, a+'?ref=x', b, a+'posts/1', 'https://example.org/groups/x/'])], [a,b]);
  assert.equal((await ctx.iniciar({filaGrupos:[a]})).ok, false);
});

for (const estado of ['falha','pendente','publicada','indeterminada']) {
  test('resumo e contagem para ' + estado, async () => {
    const {ctx, dados, alarmes} = await ambiente({filaGrupos:[a,b], indiceAtual:0, resultados:[], delayMin:30, delayMax:30});
    await ctx.finalizar(dados,a,{estado});
    assert.equal(alarmes.length,1);
    await ctx.finalizar(dados,b,{estado:'falha'});
    assert.deepEqual([...dados.gruposPostados], estado === 'publicada' ? [a] : []);
    assert.equal(dados.filaAtiva,false);
    assert.ok(dados.logsFila.at(-1).includes(estado+': '+(estado === 'falha'?2:1)));
  });
}

test('reinício durante envio interrompe sem reenviar', async () => {
  const {dados,alarmes} = await ambiente({filaAtiva:true,executandoTurno:true,execucao:'x'});
  assert.equal(dados.filaAtiva,false);
  assert.equal(alarmes.length,0);
});

test('reinício em espera restaura o alarme', async () => {
  const proximoPostEm = Date.now()+60000;
  const {alarmes} = await ambiente({filaAtiva:true,execucao:'x',proximoPostEm});
  assert.deepEqual(alarmes,[proximoPostEm]);
});

test('timeout libera o turno e não injeta script', async () => {
  const {ctx,dados} = await ambiente({filaGrupos:[a,b],indiceAtual:1,resultados:[]});
  Object.assign(dados,{filaAtiva:true,execucao:'x',executandoTurno:true});
  ctx.esperarCarregamento = async () => false;
  ctx.chrome.tabs = { create: async () => ({id:1}), get: async () => ({url:a}) };
  await ctx.executar('x',b);
  assert.equal(dados.executandoTurno,false);
  assert.equal(dados.resultados[0].estado,'falha');
});

test('execução antiga não altera uma nova fila e início simultâneo é recusado', async () => {
  const {ctx,dados} = await ambiente();
  Object.assign(dados,{filaAtiva:true,execucao:'nova'});
  assert.equal((await ctx.iniciar({filaGrupos:[a,b],mensagem:'x'})).ok,false);
  ctx.chrome.tabs = { create: async () => { throw Error('aba fechada'); } };
  await ctx.executar('antiga',a);
  assert.deepEqual(dados,{filaAtiva:true,execucao:'nova'});
});

test('carregamento já concluído é detectado sem outro evento da aba', async () => {
  const {ctx} = await ambiente();
  const listeners = new Set();
  ctx.chrome.tabs = {
    get: async () => ({status:'complete'}),
    onUpdated: {
      addListener: fn => listeners.add(fn),
      removeListener: fn => listeners.delete(fn)
    }
  };
  assert.equal(await ctx.esperarCarregamento(42, 50), true);
  assert.equal(listeners.size, 0);
});

for (const modo of ['confirmada','pendente','falha','indeterminada','navegada','voltou',
  'recarregada','fixada','outraJanela','pendenteUrl','cancelada','erroFechar','semDocumento','ultimo']) {
  test('fechamento após publicação — ' + modo, async () => {
    const {ctx,dados,alarmes} = await ambiente();
    Object.assign(dados,{filaAtiva:true,execucao:'x',executandoTurno:true,
      filaGrupos:modo === 'ultimo' ? [a] : [a,b],indiceAtual:0,resultados:[],delayMin:30,delayMax:30});
    const estado = ['pendente','falha','indeterminada'].includes(modo) ? modo : 'publicada';
    const aba = { id:42, windowId:3, url:a, status:'complete' };
    const eventos = new Set(), removidas = [], esperas = [], criadas = [], verificacoes = [];
    let envios = 0;
    ctx.esperarCarregamento = async () => true;
    ctx.chrome.tabs = {
      create: async op => { criadas.push(op.url); return {...aba}; },
      get: async id => ({...aba, id}),
      onUpdated: {addListener: fn => eventos.add(fn), removeListener: fn => eventos.delete(fn)},
      remove: async id => {
        removidas.push(id);
        if (modo === 'erroFechar') throw Error('aba indisponível');
      }
    };
    ctx.chrome.scripting = {executeScript: async ({target,func}) => {
      if (func.name === 'publicar') {
        envios++;
        return [{documentId:modo === 'semDocumento' ? undefined : 'doc', result:{estado}}];
      }
      verificacoes.push([target.tabId,target.documentIds[0],esperas.length]);
      return [{frameId:0,documentId:modo === 'recarregada' ? 'outro' : 'doc',result:aba.url}];
    }};
    ctx.setTimeout = (fn, ms) => {
      esperas.push([ms,dados.indiceAtual,dados.resultados[0]?.estado,removidas.length]);
      if (modo === 'navegada') aba.url = a + '?outra=1';
      if (modo === 'voltou') for (const evento of eventos) evento(42,{url:b});
      if (modo === 'fixada') aba.pinned = true;
      if (modo === 'outraJanela') aba.windowId = 4;
      if (modo === 'pendenteUrl') aba.pendingUrl = b;
      if (modo === 'cancelada') Object.assign(dados,{filaAtiva:false,statusFila:'Parada'});
      for (const evento of eventos) evento(99,{url:b});
      queueMicrotask(fn);
    };
    await ctx.executar('x',a);
    assert.deepEqual(criadas,[a]);
    assert.equal(envios,1);
    assert.equal(eventos.size,0);
    assert.equal(dados.resultados[0].estado,estado);
    assert.equal(dados.indiceAtual,1);
    assert.equal(alarmes.length,modo === 'ultimo' ? 0 : 1);
    assert.deepEqual(esperas,estado === 'publicada' && modo !== 'semDocumento' ? [[3000,1,'publicada',0]] : []);
    assert.deepEqual(removidas,['confirmada','ultimo','erroFechar'].includes(modo) ? [42] : []);
    if (removidas.length) assert.deepEqual(verificacoes,[[42,'doc',1]]);
    if (modo === 'erroFechar') assert.match(dados.logsFila.at(-1),/Sem reenvio/);
  });
}

test('janela oculta não bloqueia Escreva algo e o editor novo recebe o clique de publicação', async () => {
  const {ctx,dados} = await ambiente();
  Object.assign(dados,{filaAtiva:true,execucao:'x',mensagem:'teste'});
  let abriu = false;
  let cliques = 0;
  const elemento = {
    getClientRects: () => [1], closest: () => null, getAttribute: () => null,
    dispatchEvent() {}, scrollIntoView() {}, isConnected:true
  };
  const abrir = {...elemento, innerText:'Escreva algo...', click() { abriu = true; }};
  const editor = {...elemento, innerText:'', focus() {}};
  const botao = {...elemento, innerText:'Publicar', click() { cliques++; },
    getBoundingClientRect: () => ({width:100,height:40})};
  const dialog = {...elemento, querySelectorAll: () => [botao],
    querySelector: seletor => seletor.includes('contenteditable') ? editor : null};
  const oculta = {getClientRects: () => []};
  Object.assign(ctx, {
    location:new URL(a), window:{}, PointerEvent:class {}, MouseEvent:class {},
    getComputedStyle: () => ({visibility:'visible'}),
    document:{
      execCommand: (_,__,texto) => { editor.innerText = texto; },
      querySelectorAll(seletor) {
        if (seletor.includes('dialog')) return abriu ? [oculta,dialog] : [oculta];
        if (seletor.includes('alert')) return cliques ? [{innerText:'Sua publicação foi publicada'}] : [];
        return [abrir];
      }
    }
  });
  assert.equal((await ctx.publicar('x',a)).estado,'publicada');
  assert.equal(cliques,1);
});
