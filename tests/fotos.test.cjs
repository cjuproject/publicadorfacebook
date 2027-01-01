const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');

test('painel restaura foto antiga, mantém ordem, rejeita lote inválido e limpa todas', async () => {
  const el = {}, comandos = [];
  const criar = () => ({ value: '', style: {}, dataset: {}, classList: { remove() {} },
    filhos: [], replaceChildren() { this.filhos = []; }, append(item) { this.filhos.push(item); },
    addEventListener(evento, fn) { this[evento] = fn; } });
  const document = { getElementById: id => el[id] ??= criar(), createElement: criar, querySelectorAll: () => [] };
  const chrome = { tabs: { query: async () => [] }, runtime: {
    onMessage: { addListener() {} }, sendMessage: async m => { comandos.push(m); return {ok:true}; }
  }, storage: { onChanged: { addListener() {} }, local: {
    get: (_, fn) => fn({ imagemSalva: { name:'antiga', dataUrl:'data:image/png;base64,AA==' } })
  } } };
  class FileReader {
    readAsDataURL(f) {
      this.result = 'data:image/png;base64,AA==';
      setTimeout(() => this.onload(), f.name === 'a' ? 10 : 0);
    }
  }
  vm.runInNewContext(fs.readFileSync(require.resolve('../fb-autoposter/app.js'), 'utf8'),
    { chrome, document, FileReader, setInterval() {} });
  const fotos = () => el.imgThumb.filhos.map(f => f.alt);
  assert.deepEqual(fotos(), ['antiga']);
  const files = ['a','b','c'].map(name => ({ name, size: 1024, type:'image/png' }));
  await el.imagemInput.change({target:{files}});
  assert.deepEqual(fotos(), ['a','b','c']);
  assert.equal(comandos[0].imagemSalva.length,3);
  files[1].size = 5000000;
  await el.imagemInput.change({target:{files}});
  assert.equal(comandos.length,1);
  assert.deepEqual(fotos(), ['a','b','c']);
  await el.btnRemoverImg.click();
  assert.deepEqual(fotos(), []);
  assert.equal(comandos[1].imagemSalva,null);
});
