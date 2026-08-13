# Codex Usage Monitor

Monitor local e independente para acompanhar o consumo do Codex em uma interface web. A aplicacao usa apenas Node.js e APIs nativas do Windows, sem frameworks ou dependencias npm externas.

> Screenshot: adicione aqui uma captura do dashboard antes da publicacao. Nenhum arquivo de imagem ficticio e referenciado neste README.

## Funcionalidades

- Consulta local do limite semanal e das metricas de uso da conta.
- Dashboard responsivo servido somente em `127.0.0.1:3210`.
- Integracao com o Codex App Server por JSON-RPC sobre stdio.
- Inicializacao por npm ou duplo clique no Windows.
- Deteccao de instancia existente e protecao contra conflito de porta.
- Execucao em segundo plano, com PID e logs locais em `.runtime/`.
- Instalacao opcional no Startup do usuario atual, sem privilegios administrativos.
- Encerramento restrito ao processo iniciado e registrado pelo projeto.

## Requisitos

- Windows 11.
- Node.js disponivel no `PATH`.
- Codex CLI disponivel no `PATH`.
- Uma sessao autenticada no Codex CLI.

As versoes usadas durante o desenvolvimento foram Node.js 24, npm 11 e Codex CLI 0.147. Versoes futuras podem exigir nova validacao.

## Instalacao

Clone ou copie o projeto para uma pasta local. Nao ha dependencias npm para instalar. Se um `package-lock.json` vier a existir, ele deve permanecer versionado.

Confirme os requisitos:

```powershell
node --version
npm --version
codex --version
```

## Autenticacao com o Codex CLI

Autentique-se pelo fluxo oficial do Codex CLI antes de iniciar o monitor. O projeto nao armazena, copia nem exibe tokens de autenticacao. Os dados de sessao continuam sob responsabilidade do Codex CLI no ambiente local do usuario.

## Inicializacao manual

No terminal, a partir da raiz do projeto:

```powershell
npm start
```

Depois, abra [http://127.0.0.1:3210](http://127.0.0.1:3210). O processo permanece associado ao terminal nesse modo.

## Inicializacao com duplo clique

Execute `Iniciar Monitor.bat`. O inicializador:

1. valida Node.js, Codex CLI e os arquivos essenciais;
2. identifica com seguranca se a porta 3210 ja pertence ao monitor;
3. inicia `server.js` em segundo plano quando necessario;
4. grava PID e logs em `.runtime/`;
5. aguarda uma resposta valida e abre o navegador padrao.

Executar o arquivo novamente apenas reutiliza a instancia existente. Se outro programa ocupar a porta, ele nao sera encerrado.

Para parar uma instancia criada pelo inicializador, execute `Parar Monitor.bat`. O encerrador exige que o PID registrado ainda seja um processo Node executando o caminho absoluto do `server.js` deste projeto. Uma instancia iniciada manualmente nao e encerrada automaticamente.

## Startup do Windows

Execute `Instalar no Startup.bat` para criar um atalho na pasta Startup do usuario atual. No login, o monitor inicia discretamente, sem abrir o navegador e sem criar uma segunda instancia.

Execute `Remover do Startup.bat` para excluir somente o atalho reconhecido como pertencente a este projeto. Os dois comandos foram projetados para funcionar sem elevacao administrativa.

## Arquitetura

```text
Navegador local
  -> servidor HTTP Node.js
  -> Codex App Server via stdio/JSON-RPC
  -> metodos de limites e uso da conta
```

- `server.js`: servidor HTTP local, arquivos estaticos e cliente JSON-RPC.
- `public/`: dashboard aprovado, executado no navegador.
- `scripts/`: inicializacao, encerramento e gerenciamento do Startup.
- `.runtime/`: PID e logs locais; a pasta nao deve ser versionada.
- `probe-usage.js`: utilitario de diagnostico direto do App Server.

## Comandos npm

```powershell
npm start
npm run check
```

`npm run check` valida a sintaxe de `server.js` e `public/app.js`.

## Seguranca e privacidade

- O servidor escuta apenas em `127.0.0.1`; ele nao foi projetado para exposicao na rede.
- Os inicializadores nao usam encerramento generico de `node.exe` e nao matam um processo apenas porque ele ocupa a porta.
- `.env`, `.codex/`, credenciais, sessoes, logs, PIDs e `.runtime/` estao excluidos pelo `.gitignore`.
- Os logs registram apenas a saida do servidor e nao devem receber tokens ou respostas de uso. Ainda assim, revise-os antes de compartilhar diagnosticos.
- Nao publique arquivos locais de autenticacao, capturas com dados pessoais ou valores reais de consumo.

## Limitacoes conhecidas

- O projeto depende de metodos do Codex App Server que podem mudar entre versoes do Codex CLI.
- A autenticacao deve existir previamente no Codex CLI.
- O encerrador automatico atua apenas sobre instancias iniciadas pelo inicializador e registradas em `.runtime/monitor.pid`.
- Tokens consumidos e percentual do limite semanal sao metricas diferentes; nao devem ser comparados como se medissem a mesma unidade.
- A execucao foi projetada para Windows; outros sistemas podem executar `npm start`, mas os inicializadores nao sao portaveis.

## Aviso

Este e um projeto independente e nao oficial. Nao e afiliado, patrocinado nem mantido pela OpenAI.

## Licenca

Este projeto e disponibilizado sob a licenca MIT. Consulte o arquivo `LICENSE`.
