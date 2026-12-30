# FB AutoPoster by CJU

Extensão para navegadores baseados em Chromium, desenvolvida com Manifest V3, para organizar uma fila de publicações em grupos do Facebook.

> **2.4.1 em teste** · Branch `fix/2.4.1-confirmacao`. Os sete testes simulados passaram. A validação no Facebook real continua pendente.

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
    └── logo.svg
```

## Instalação para desenvolvimento

1. Baixe ou clone este repositório.
2. Extraia os arquivos, caso tenha baixado o ZIP.
3. Abra `chrome://extensions` no Google Chrome ou a página de extensões do navegador Chromium compatível.
4. Ative **Modo do desenvolvedor**.
5. Clique em **Carregar sem compactação** e selecione a pasta `fb-autoposter`.
6. Abra o Facebook em uma aba, faça login normalmente e abra o painel da extensão.

No Microsoft Edge, acesse `edge://extensions` e siga os mesmos passos.

## Configuração OAuth

O `manifest.json` contém um valor de exemplo em `oauth2.client_id`:

`SEU_CLIENT_ID_AQUI.apps.googleusercontent.com`

O login Google não funcionará até que seja configurado um Client ID válido no Google Cloud e o identificador correspondente seja configurado no manifesto. O uso básico do painel não deve ser confundido com autenticação Google.

## Compatibilidade

O projeto usa APIs de extensão do Chromium e Manifest V3. A compatibilidade com Chrome, Edge e Brave deverá ser validada por testes em cada navegador. Outros navegadores podem exigir ajustes.

## Avisos importantes

- Esta é uma ferramenta experimental e não há garantia de que os seletores e fluxos de interface continuem funcionando quando o Facebook alterar suas páginas.
- Se aparecer **Sem confirmação**, confira o grupo antes de reenviar. O Facebook pode ter recebido a publicação mesmo que a extensão não reconheça o aviso.
- Respeite os Termos e Padrões da Comunidade do Facebook, as regras de cada grupo e as leis aplicáveis. Evite spam, conteúdo repetitivo e automações que possam prejudicar pessoas ou contas.
- A extensão não deve solicitar nem armazenar sua senha do Facebook. A sessão é a sessão já autenticada no navegador.

## Desenvolvimento e próximas melhorias

O repositório será atualizado incrementalmente. As correções serão feitas em etapas, preservando as funcionalidades existentes sempre que possível.

Sugestões iniciais de trabalho:

1. Revisar o fluxo de execução da fila e evitar responsabilidades duplicadas entre scripts.
2. Validar os avisos de sucesso, aprovação e erro no Facebook real, com texto e imagem.
3. Tratar falhas, interrupções e retomada após reiniciar o navegador.
4. Validar permissões e compatibilidade entre navegadores.
5. Revisar segurança, acessibilidade e interface.

## Testes da versão 2.4.1

Na raiz do repositório, com Node.js instalado, execute `node tests/confirmacao.cjs`. O teste simula a janela e os avisos do Facebook sem enviar publicações.

| Cenário | Resultado esperado |
| --- | --- |
| Janela fechada sem aviso | Sem confirmação |
| Janela fechada com novo aviso de sucesso reconhecido | Publicado |
| Aviso de sucesso anterior ao clique | Sem confirmação |
| Aviso de sucesso com a janela ainda aberta | Sem confirmação |
| Aviso de aprovação pendente | Aguardando aprovação |
| Erro explícito reconhecido | Falha |
| Mensagem de sucesso com ressalva de aprovação | Aguardando aprovação |

Em 30/12/2026, os sete cenários passaram com um clique por cenário no Node.js 26.15.0. Os quatro scripts da extensão passaram na verificação de sintaxe com `node --check`. A instalação e a execução da fila completa em navegador ainda precisam de validação.

## Manutenção da documentação

Em cada branch de trabalho, atualize este README junto com as alterações. Registre a versão, as correções, os testes executados e as pendências antes de integrar a branch à principal.

## Histórico de versões

### 2.4.1 — Confirmação de publicação em teste

- A extensão só registra sucesso quando a janela de composição fecha e aparece um novo aviso de sucesso reconhecido.
- O envio automático faz no máximo um clique em publicar por tentativa.
- A fila distingue grupos com tentativa de envio dos grupos com publicação confirmada. O registro indica também erros, aprovação pendente e envios sem confirmação.

### 2.4 — Base inicial
- Importação da versão enviada para o repositório.
- Documentação inicial e instruções de instalação.
