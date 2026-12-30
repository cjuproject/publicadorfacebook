"""Teste opcional com Chromium e Playwright. Todas as requisições são interceptadas."""
from pathlib import Path
from playwright.sync_api import sync_playwright

codigo = (Path(__file__).resolve().parents[1] / 'fb-autoposter/background.js').read_text()
publicar = codigo[codigo.index('async function publicar('):codigo.index('chrome.action')]
pagina = """
<meta charset="utf-8">
<span onclick="document.querySelector('main').setAttribute('role','dialog')">Escreva algo...</span>
<main>
<input type="file" onchange="if(this.files.length) document.querySelector('img').setAttribute('aria-label','Remover foto')">
<img><div contenteditable="true"></div>
<button disabled style="width:120px;height:40px" onclick="window.cliques++;document.querySelector('aside').innerText='Sua publicação foi publicada'">Postar</button>
</main><aside role="alert"></aside>
"""
with sync_playwright() as p:
    browser = p.chromium.launch(executable_path='/usr/bin/chromium')
    page = browser.new_page()
    page.on("pageerror", lambda e: print(e))
    page.route('**/*', lambda r: r.fulfill(content_type='text/html', body=pagina))
    for modo in ['formatacao', 'remontagem', 'cancelamento', 'divergencia']:
        page.goto('https://www.facebook.com/groups/123/')
        resultado = page.evaluate(r"""async modo => {
          window.cliques=0;
          const cfg={filaAtiva:true,execucao:'x',mensagem:'Texto de teste\nLink https://example.org',
            imagemSalva:{name:'foto.png',type:'image/png',dataUrl:'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII='}};
          const chrome={storage:{local:{get:async()=>({...cfg})}}};
          document.querySelector('[contenteditable]').addEventListener('input', e=>{
            setTimeout(()=>{
              const editor=e.target;
              if(modo==='formatacao') editor.innerHTML='<p>Texto&nbsp;de teste</p><p>Link <a>https://example.org</a></p>';
              if(modo==='remontagem') editor.replaceWith(editor.cloneNode(true));
              if(modo==='divergencia') {
                editor.innerText='Outra mensagem';
                const agora=Date.now();
                setTimeout(()=>{Date.now=()=>agora+30000;},800);
              }
              if(modo==='cancelamento') cfg.filaAtiva=false;
              document.querySelector('button').disabled=false;
            },700);
          },{once:true});
        """ + publicar + """
          return await publicar('x',location.href);
        }""", modo)
        print(modo, resultado)
        if modo == 'divergencia':
            assert page.evaluate('window.cliques') == 0 and 'Texto' in resultado['motivo']
        elif modo == 'cancelamento':
            assert page.evaluate('window.cliques') == 0 and resultado.get('motivo') == 'Cancelada'
        else:
            assert page.evaluate('window.cliques') == 1 and resultado.get('estado') == 'publicada'
    browser.close()
