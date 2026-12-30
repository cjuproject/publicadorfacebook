const assert = require('node:assert/strict');
const src = require('node:fs').readFileSync(__dirname + '/../fb-autoposter/background.js', 'utf8');
const run = new Function('dialog','document','esperar','acharBotaoPostar','cliqueReal','sleep',
  src.slice(src.indexOf('const enviarUmaVez ='), src.indexOf('return await enviarUmaVez();')) + 'return enviarUmaVez()');
(async () => {
  for (const [msg, open, stale, expected] of [
    ['', false, false, 'Sem confirmação'],
    ['Sua publicação foi publicada.', false, false, 'ok'],
    ['Post published', false, true, 'Sem confirmação'],
    ['Post published', true, false, 'Sem confirmação'],
    ['Pending approval', false, false, 'Aguardando aprovação'],
    ['Não foi possível publicar', true, false, 'erro'],
    ['Post published pending approval', false, false, 'Aguardando aprovação']
  ]) {
    let clicks = 0;
    const dialog = {isConnected:true};
    const doc = {querySelectorAll: () => clicks || stale ?
      [{innerText:msg, getClientRects:()=>[1], closest:()=>null}] : []};
    const r = await run(dialog,doc,()=>true,()=>true,()=>{ clicks++; dialog.isConnected=open; },async()=>{});
    assert.equal(clicks,1);
    assert.ok((r.ok ? 'ok' : r.estado || r.motivo).includes(expected));
  }
  console.log('7 testes passaram');
})().catch(e => {console.error(e); process.exitCode=1;});
