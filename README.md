# FB AutoPoster by CJU

Extensão para navegadores baseados em Chromium, desenvolvida com Manifest V3, para organizar uma fila de publicações em grupos do Facebook.

> **Status:** versão experimental 2.4.3. A integração com o Facebook ainda precisa de validação em grupos de teste autorizados.

## Funcionalidades presentes nesta versão

- Painel da extensão para preparar publicações.
- Leitura de grupos a partir de uma sessão do Facebook aberta no navegador.
- Seleção e filtragem de grupos.
- Publicação de texto e imagem.
- Fila de publicações com intervalo configurável.
- Registro de atividades e estado da fila.
- Armazenamento local das configurações com `chrome.storage`.

## Estrutura

```text
fb-autoposter/
├── manifest.json
├── app.html
├── app.js
├── background.js
├── content.js
├── popup.html
├── popup.js
└── icons/
    ├── logo.svg
    └── logo{16,48,128}.png
```

## Instalação para desenvolvimento

1. Baixe ou clone este repositório.
2. Extraia os arquivos, caso tenha baixado o ZIP.
3. Abra `chrome://extensions` no Google Chrome ou a página de extensões do navegador Chromium compatível.
4. Ative **Modo do desenvolvedor**.
5. Clique em **Carregar sem compactação** e selecione a pasta `fb-autoposter`.
6. Abra o Facebook em uma aba, faça login normalmente e abra o painel da extensão.

No Microsoft Edge, acesse `edge://extensions` e siga os mesmos passos.

## Uso e resultados

Selecione pelo menos dois grupos diferentes, confira o texto e a imagem opcional (até 4 MB) e inicie a fila. O intervalo mínimo aceito é de 30 segundos. A extensão usa a sessão do Facebook aberta no navegador. A opção Google foi retirada porque não havia um cliente OAuth configurado.

O painel mostra o resultado de cada tentativa e um resumo ao final.

- **Publicada** indica que apareceu uma nova mensagem de confirmação reconhecida na página.
- **Pendente** indica uma mensagem reconhecida de espera por aprovação.
- **Falha** indica que a preparação não pôde ser concluída.
- **Indeterminada** indica ausência de confirmação reconhecida ou perda de comunicação com a página. Confira o grupo antes de repetir qualquer envio.

Cada tentativa faz no máximo um clique de publicação. A detecção depende de mensagens específicas em português ou inglês e pode falhar com alterações na interface. A prévia do anexo não garante que o servidor concluiu o upload.

Parar cancela os próximos envios e não desfaz um clique já realizado. Ao reiniciar o serviço, uma espera agendada é restaurada. Uma tentativa interrompida exige conferência manual. Iniciar outra fila substitui os resultados e registros anteriores. Mensagem, imagem e grupos ficam no armazenamento local do navegador.

## Compatibilidade

O projeto usa APIs de extensão do Chromium e Manifest V3. A compatibilidade com Chrome, Edge e Brave deverá ser validada por testes em cada navegador. Outros navegadores podem exigir ajustes.

## Avisos importantes

- Esta é uma ferramenta experimental e não há garantia de que os seletores e fluxos de interface continuem funcionando quando o Facebook alterar suas páginas.
- O fechamento de uma janela/modal não comprova, por si só, que uma publicação foi efetivamente publicada. Essa verificação será aprimorada nas próximas versões.
- Respeite os Termos e Padrões da Comunidade do Facebook, as regras de cada grupo e as leis aplicáveis. Evite spam, conteúdo repetitivo e automações que possam prejudicar pessoas ou contas.
- A extensão não deve solicitar nem armazenar sua senha do Facebook. A sessão é a sessão já autenticada no navegador.

## Validação

Na raiz do repositório, use `node --test` com Node.js 22 ou superior. Os testes simulam as APIs do Chromium e não acessam o Facebook.

Para validar a extensão manualmente, recarregue a pasta em `chrome://extensions`, confira a rejeição de um único grupo e use apenas grupos de teste autorizados. Verifique texto, imagem, moderação, cancelamento, fechamento da aba e reinício durante a espera. Compare o resumo com o resultado visível em cada grupo antes de repetir uma tentativa.

## Próximos passos

- Validar os seletores e as mensagens de confirmação em cada navegador suportado.
- Consolidar os scripts antigos de popup e conteúdo após verificar os fluxos em navegador.
- Permitir consulta e limpeza do histórico local.

## Histórico de versões

### 2.4.3 — Clique automático em Postar

Após preencher o editor, a extensão aguarda até 25 segundos pelo conteúdo esperado e pelo botão habilitado. Quando as verificações passam por um segundo, revalida a fila e clica uma vez automaticamente. A comparação tolera diferenças de espaços e quebras de linha geradas pelo editor. Se o texto, a prévia ou o botão não forem reconhecidos, consulte o motivo no registro.

O teste opcional `python tests/editor.py` requer Playwright para Python e Chromium em `/usr/bin/chromium`. Ele simula o editor com texto, link e anexo e intercepta todas as requisições da página.

### 2.4.2 — Abertura do editor

- Ignora janelas ocultas e procura o editor visível aberto pelo clique em “Escreva algo…”.
- Verifica o estado da aba se o evento de carregamento já passou. Se a página ainda carregar recursos após 20 segundos, procura o editor apenas no destino validado.
- Se o grupo abrir sem o editor, confira o registro do painel. Antes de reiniciar, verifique se houve algum envio e desmarque os grupos já publicados.

### 2.4.1 — Confiabilidade da fila

- Separa falhas, confirmações, moderação e resultados indeterminados.
- Verifica destino, conteúdo e prévia de imagem antes do clique.
- Evita inícios simultâneos e descarta resultados de execuções antigas.
- Trata timeout, interrupções e recuperação de alarmes.
- Exibe dados externos como texto, reduz permissões e usa ícones PNG no manifesto.
- Inclui testes automatizados da fila.

### 2.4 — Base inicial
- Importação da versão enviada para o repositório.
- Documentação inicial e instruções de instalação.
