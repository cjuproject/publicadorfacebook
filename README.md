# FB AutoPoster by CJU

Extensão para navegadores baseados em Chromium, desenvolvida com Manifest V3, para organizar uma fila de publicações em grupos do Facebook.

> **Status:** versão experimental 2.5.1. A publicação com seis fotos agrupadas foi confirmada em um teste real. O fechamento automático ainda precisa de validação em grupos de teste autorizados.

## Funcionalidades presentes nesta versão

- Painel da extensão para preparar publicações.
- Leitura de grupos a partir de uma sessão do Facebook aberta no navegador.
- Seleção e filtragem de grupos.
- Publicação de texto e várias fotos juntas.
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
6. Faça login no Facebook no mesmo perfil do navegador e abra o painel da extensão. A aba do Facebook pode ser fechada.

No Microsoft Edge, acesse `edge://extensions` e siga os mesmos passos.

### Atualização sem remover a extensão

Salve o rascunho, aguarde a fila terminar e feche o painel. Atualize os arquivos na mesma pasta que já contém o `manifest.json` carregado pelo navegador. No mesmo perfil, use **Recarregar** no cartão da extensão e abra o painel novamente. Confira a versão e o histórico. Não desinstale a extensão nem limpe os dados dela. Outra pasta ou perfil pode criar uma instalação separada. Faça uma cópia particular dos textos importantes antes da atualização.

## Uso e resultados

Clique em **Puxar meus grupos**. A extensão abre uma aba temporária visível na mesma janela, acessa `/groups/joins/` e rola a lista. Mantenha essa aba em primeiro plano até ela fechar. Se o Facebook exigir login, conclua o acesso normalmente e repita a busca. O indicador de aba aberta não confirma o login.

O registro mostra a versão, a quantidade anterior em cache, o progresso e o motivo da parada. **Cache mantido** significa que a lista exibida continua sendo a anterior. **Coleta nova** informa quantos grupos foram lidos nesta tentativa. Se o título não revelar o total, a extensão pede confirmação antes de usar uma lista possivelmente parcial. O filtro é limpo após importar.

Se a paginação travar, deixe uma única aba de [grupos dos quais participa](https://www.facebook.com/groups/joins/) aberta na mesma janela. Role até o final, aguarde os novos lotes e repita até alcançar o total indicado. Volte ao painel e clique em **Importar da aba aberta**. Essa opção lê os itens presentes na página sem fechar a aba. Se o Facebook descartar linhas antigas, a leitura manual pode ficar incompleta. Tente a busca automática novamente.

Use apenas contas e grupos em que tenha autorização. Prefira perfis de navegador separados para contas diferentes, pois o cache e o histórico são compartilhados no perfil. Ao relatar um problema, compartilhe somente a versão, as contagens e o motivo da parada. O progresso da busca não inclui nomes nem endereços de grupos. Outros registros da fila podem conter endereços privados.

A busca preserva as seleções dos endereços reencontrados. Uma busca bem-sucedida substitui a lista salva. Erros e resultados vazios mantêm a lista anterior. Confira os grupos antes de iniciar a fila, especialmente ao trocar de conta. O contador inclui seleções ocultas pelo filtro.

Selecione pelo menos dois grupos diferentes. Em **Fotos da mesma publicação**, escolha as fotos juntas usando Ctrl ou Shift. Confira as miniaturas e a quantidade antes de iniciar a fila. Cada grupo recebe uma única publicação com todas as imagens selecionadas e o texto opcional. Cada nova seleção substitui a anterior. Use **Remover todas** para publicar só texto. O intervalo mínimo é de 30 segundos.

Use PNG, JPEG ou WebP de até 4 MB por foto. A permissão `unlimitedStorage` amplia o espaço local para armazenar várias fotos. Ainda existem limites de memória, tamanho de mensagem do navegador e restrições do Facebook. Se a gravação falhar, a seleção anterior permanece. Confira a prévia antes de iniciar.

O painel mostra o resultado de cada tentativa e um resumo ao final.

- **Publicada** indica que apareceu uma nova mensagem de confirmação reconhecida na página.
- **Pendente** indica uma mensagem reconhecida de espera por aprovação.
- **Falha** indica que a preparação não pôde ser concluída.
- **Indeterminada** indica ausência de confirmação reconhecida ou perda de comunicação com a página. Confira o grupo antes de repetir qualquer envio.

Cada tentativa abre uma nova aba de trabalho em segundo plano. Após registrar **Publicada**, a extensão espera três segundos e verifica se a aba ainda contém o mesmo documento do grupo na mesma janela. Se as verificações passarem, ela fecha essa aba, mesmo se você estiver olhando para ela. Fixe a aba para mantê-la aberta. A espera não aumenta o intervalo já agendado para o próximo grupo.

Abas pessoais não são reutilizadas. A extensão preserva a aba de trabalho se detectar navegação, recarga, mudança de janela, interrupção ou falta de confirmação. Tentativas pendentes, falhas e indeterminadas ficam abertas para conferência. Se o navegador não permitir fechar a aba, o resultado confirmado continua salvo e não há reenvio.

Cada tentativa faz no máximo um clique de publicação. A detecção depende de mensagens específicas em português ou inglês e pode falhar com alterações na interface. A prévia do anexo não garante que o servidor concluiu o upload.

Parar cancela os próximos envios e não desfaz um clique já realizado. Ao reiniciar o serviço, uma espera agendada é restaurada. Uma tentativa interrompida exige conferência manual. Iniciar outra fila substitui os resultados e registros anteriores. Mensagem, imagem e grupos ficam no armazenamento local do navegador.

### Histórico de textos

Clique em **Salvar texto no histórico** para guardar o conteúdo exato do campo, incluindo espaços e quebras de linha. O botão não guarda imagens, não inicia a fila e não envia nada ao Facebook. Textos idênticos voltam ao topo sem duplicação. O histórico fica no armazenamento local da extensão, compartilhado pelas contas do mesmo perfil de navegador. Se faltar espaço, a gravação falha e o texto continua no campo.

Abra **Histórico de textos neste navegador**, escolha uma entrada e confira a prévia. **Usar texto** pede confirmação antes de substituir um conteúdo diferente. Cancele para salvar o rascunho primeiro. Salve antes de fechar o painel, pois não há salvamento automático do rascunho. A reutilização fica desativada durante a fila.

## Compatibilidade

O projeto usa APIs de extensão do Chromium e Manifest V3. A compatibilidade com Chrome, Edge e Brave deverá ser validada por testes em cada navegador. Outros navegadores podem exigir ajustes.

## Avisos importantes

- Esta é uma ferramenta experimental e não há garantia de que os seletores e fluxos de interface continuem funcionando quando o Facebook alterar suas páginas.
- O fechamento de uma janela/modal não comprova, por si só, que uma publicação foi efetivamente publicada. Essa verificação será aprimorada nas próximas versões.
- Respeite os Termos e Padrões da Comunidade do Facebook, as regras de cada grupo e as leis aplicáveis. Evite spam, conteúdo repetitivo e automações que possam prejudicar pessoas ou contas.
- A extensão não deve solicitar nem armazenar sua senha do Facebook. A sessão é a sessão já autenticada no navegador.

## Validação

Na raiz do repositório, use `node --test` com Node.js 22 ou superior. Os testes simulam as APIs do Chromium e não acessam o Facebook.

Para testar apenas a importação, execute `node --test tests/grupos.test.cjs`. Os cenários cobrem carregamento gradual, links duplicados e inválidos, login, falha de leitura, lista vazia, aba ativada pelo usuário e recuperação de seleções. Para conferir manualmente sem enviar nada, feche as abas do Facebook mantendo a sessão e clique em **Puxar meus grupos**. Compare com a lista do Facebook e repita com o feed aberto. Não inicie a fila.

Para validar a extensão manualmente, recarregue a pasta em `chrome://extensions`, confira a rejeição de um único grupo e use apenas grupos de teste autorizados. Verifique texto, imagem, moderação, cancelamento, fechamento da aba e reinício durante a espera. Compare o resumo com o resultado visível em cada grupo antes de repetir uma tentativa.

## Próximos passos

- Validar os seletores e as mensagens de confirmação em cada navegador suportado.
- Consolidar os scripts antigos de popup e conteúdo após verificar os fluxos em navegador.
- Permitir consulta e limpeza do histórico local.

## Histórico de versões

### 2.5.1 — Fotos agrupadas na prévia

Quando a última miniatura exibe um contador como **+2**, ela representa duas fotos. Assim, quatro fotos seguidas dessa miniatura representam seis. A extensão confere a posição do contador na grade e a quantidade antes de preencher o texto e antes do clique. Se a interface não permitir validar a contagem, a tentativa termina sem clique.

### 2.5.0 — Várias fotos na mesma publicação

Uma única seleção de arquivos é entregue ao editor por grupo. A extensão aguarda até 45 segundos pelas prévias de várias fotos e confere novamente a quantidade antes do clique. Se o editor não aceitar várias fotos ou a contagem não corresponder, a tentativa falha sem clique. A verificação depende dos controles visíveis do Facebook e não comprova o recebimento dos arquivos pelo servidor. Uma foto salva na versão anterior continua disponível.

### 2.4.9 — Fechamento após confirmação

Mantém a rotina de publicação da versão 2.4.8. O fechamento ocorre separadamente, após salvar o resultado e aguardar três segundos. O teste `node --test tests/fila.test.js` simula a espera, a identidade da aba e do documento, mudanças durante o intervalo, o último grupo e falhas de fechamento sem repetir a postagem.

### 2.4.8 — Texto com várias linhas e validação do editor

Para mensagens com várias linhas, a extensão oferece texto simples ao evento de colagem do editor, sem ler nem alterar a área de transferência do sistema. Se o evento não for tratado e o mesmo campo continuar vazio e focado, tenta a inserção direta. Não repete a inserção sobre um texto parcial.

A validação compara o texto visível e, em caso de diferença, reconstrói parágrafos e quebras da estrutura do editor. Espaços repetidos e quebras equivalem a um separador. A extensão não remove todos os espaços para aprovar a mensagem. Um link com texto diferente, palavras unidas sem separador estrutural ou conteúdo extra continuam impedindo o clique.

Se aparecer **Texto do editor difere da mensagem**, o registro indica o método, o tipo de diferença e os comprimentos normalizados, sem reproduzir a mensagem. A tentativa termina como falha antes do clique. A fila pode passar para **Aguardando** e seguir para o próximo grupo mesmo assim. Se a falha se repetir, pare a fila e confira os resultados antes de reiniciar. Os testes offline simulam esses casos. A interface real pode tratar eventos de colagem de outra forma.

### 2.4.7 — Reconhecimento da foto após o processamento

Quando a prévia temporária desaparece, a extensão também reconhece a combinação visível de **Editar foto/vídeo** e **Remover anexo** em português ou inglês. Um controle genérico de remoção de anexo sozinho não comprova a presença de uma foto. A verificação visual não garante a identidade do arquivo no servidor.

O editor precisa ter um único botão visível com rótulo exato de publicação. A extensão posiciona o botão e simula os eventos de pressão, confere novamente a fila, o destino, o conteúdo e o botão e só então faz um clique. Se o resultado for indeterminado, confira o grupo antes de tentar novamente. Não recarregue a extensão durante uma fila.

Para executar os cenários simulados de publicação, use `node tests/editor-simulado.cjs` com Playwright para Node.js e Chromium instalados. Para usar o Google Chrome instalado, defina a variável de ambiente `CHROME_CHANNEL` como `chrome`. O teste usa um perfil descartável, página em memória e contexto offline, sem abrir o Facebook. Ele cobre a troca da prévia, texto, imagem, cancelamento, mudanças de destino ou conteúdo, botões ambíguos e ausência de confirmação.

### 2.4.6 — Conferência do total e recuperação

A busca reconhece o título “Todos os grupos dos quais você participa” e variantes em português e inglês. O total depende da conta. A coleta automática usa uma aba visível e compara links únicos com o número indicado. Layouts diferentes, outros idiomas, conexão lenta e listas que excedam quatro minutos de coleta podem exigir conferência manual.

### 2.4.5 — Paginação e histórico local

A busca percorre os painéis que contêm os links em passos sobrepostos e acumula grupos mesmo quando linhas anteriores saem da tela. Ao chegar ao fim, volta um passo e avança novamente para disparar a paginação. Aguarda 22 leituras estáveis no fim, com prazo de quatro minutos para a coleta. Se reconhecer um total no título e a lista travar abaixo dele, informa a diferença e mantém a lista salva. Sem total reconhecido, a estabilidade é uma estimativa e pode haver resultados parciais.

O teste de regressão simula 78 grupos em lotes de até 20, linhas recicladas e uma paginação travada. O teste do histórico verifica persistência, confirmação de substituição, falha de gravação e ausência de comandos de envio. Para repetir no navegador, recarregue a extensão e reabra o painel, deixe o feed aberto, clique em **Puxar meus grupos** e compare o contador sem filtro com a lista da conta. Salve um texto com várias linhas, reabra o painel e confira a prévia. Não é necessário iniciar a fila.

### 2.4.4 — Busca automática de grupos

A busca anterior aceitava atalhos do feed como resultado suficiente. Agora a extensão consulta diretamente a lista de grupos e aguarda cinco leituras estáveis, com limite de 90 leituras. A aba temporária é fechada quando permanece em segundo plano em uma rota reconhecida. Atrasos na paginação ou mudanças na interface podem produzir listas parciais. O painel volta a habilitar os controles mesmo se o armazenamento falhar.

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
