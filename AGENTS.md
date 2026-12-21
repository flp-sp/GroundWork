# AGENTS.md

Instruções para agentes de código que trabalham no **Groundwork** (nome de trabalho).
Este arquivo registra as decisões já tomadas. Leia antes de propor ou implementar qualquer coisa.

## Regras de trabalho com o dono do projeto

- **Não infira.** Se algo não estiver registrado aqui nem nos arquivos de referência, pergunte antes de implementar.
- Separe sempre o que é **decisão** (seção 3 a 8) do que é **suposição** ou **pendência** (seção 9 e 10).
- Se uma decisão nova for tomada em conversa, atualize este arquivo.
- Idioma da conversa e da documentação: português (Brasil).

## 1. O que é o produto

Um "VS Code voltado para SDD" (Spec-Driven Development). É um editor e inspetor de projeto onde a **spec é o artefato principal**, não o código.

- O app mostra **apenas arquivos markdown** e **arquivos de configuração**. O código-fonte não aparece.
- A edição de markdown é **live preview em tempo real, no estilo Obsidian**: o texto é renderizado enquanto se edita (citação vira citação, lista vira lista etc.).
- O público inclui quem faz vibe coding e quer estrutura.

## 2. Plataforma

- **Aplicativo desktop com Tauri v2 (Rust no backend + WebView).** (Decisão confirmada em 19/12/2026; substituiu a decisão anterior de Electron.)
- Ponto de atenção registrado: **verificar a compatibilidade com o terminal** (terminal embutido e CLIs dos agentes dentro do Tauri/WebView).
- Tema escuro nos protótipos atuais. Não há decisão sobre tema claro.

## 3. Estrutura de telas (modos)

São **modos diferentes do mesmo app**, escolhidos pela barra de ícones lateral. **Ainda vão existir mais modos** além dos listados.

### 3.1 Home
Tela principal. Contém:
- **Árvore de arquivos**, mostrando **todos os arquivos markdown** do projeto.
- **Editor markdown** com live preview.
- **Painel do agente principal**, com um único agente: o escolhido nas **configurações do projeto**.
- **Terminal normal** (ver 3.4).

### 3.2 Telas de agente (Claude, OpenAI, OpenCode)
- Cada tela é a **versão expandida do agente** que aparece na Home.
- Os ícones na barra lateral são: Claude, OpenAI e OpenCode (representado por um "O").
- **Cada ícone só aparece se o provedor correspondente estiver habilitado nas configurações do aplicativo.**
- O painel de informações mostra **todas as informações relevantes do agente que for possível obter**. O protótipo mostra três grupos: **Tokens**, **Info** e **MCPs**.
- É possível **dividir a tela em duas sessões**. As duas sessões podem ser de **agentes diferentes**. Na versão atual do protótipo, a divisão esconde o painel de informações (como no layout original).

### 3.3 Git
- Tela de gerenciamento de versionamento, **no estilo do VS Code** (alterações, mensagem de commit, diff).

### 3.4 Terminal comum
- Existe um **terminal normal**, separado dos agentes.
- Fica no **canto inferior da área de trabalho**, acessível **a qualquer momento**.
- É **ocultável**, como no VS Code.

### 3.5 Configurações e novo projeto
Ver seção 5.

## 4. Agentes

- Provedores previstos: **Claude**, **OpenAI (Codex)** e **OpenCode**.
- Abordagem **CLI-first sempre que possível**.
- Há ressalva registrada: **alguns agentes, como o Codex, podem não ter suporte a CLI**. Ainda não há decisão sobre como tratar esses casos (ver pendências).
- O que aparece no painel do agente deve vir do que cada agente realmente expõe. Os valores de tokens, MCPs e informações no protótipo são **exemplos**.

## 5. Configurações: duas camadas separadas

Há uma diferença deliberada entre configuração **do aplicativo** e configuração **do projeto**. Não misture.

| Camada | Escopo | O que define (decidido) |
|---|---|---|
| **Aplicativo** | Vale para todos os projetos | Quais provedores de agente estão habilitados (controla os ícones da barra lateral) |
| **Projeto** | Vale só para o projeto aberto | Agente principal (aparece na Home), tipo de SDD, complexidade |

### Criação de novo projeto
Ao criar um projeto, o usuário define:
1. **Agente primário**
2. **Tipo de SDD**
3. **Estrutura** que será usada
4. **Complexidade**

## 6. SDD: base de conhecimento

Detalhes completos em `spec-knowledge.md`. Resumo do que foi adotado como direção:

- Referências estudadas: **GitHub Spec Kit**, **Kiro**, **OpenSpec** e **BMAD**.
- Três níveis de rigor: spec-first, spec-anchored e spec-as-source. **Spec-as-source está fora do escopo.**
- Tríade comum a todas: requisitos (o quê), design (como) e tasks (passos).

### Layout no disco (decidido)
- `.groundwork/` guarda **apenas arquivos de configuração** do projeto (ex.: `config.json`).
- Os arquivos de spec/SDD ficam na pasta **`sdd/` na raiz do projeto** criado.

### Perfis de complexidade
Os perfis abaixo são uma **síntese nossa** (não um padrão externo). Detalhes e árvores de pastas em `spec-knowledge.md`, seção 5.

| Perfil | Nível | Resumo (dentro de `sdd/`) |
|---|---|---|
| **Simples** | spec-first | `project.md` + `specs/NNN-feature/` com `spec.md` e `tasks.md` |
| **Médio** | spec-anchored leve | `constitution.md` + `steering/` (product, tech, structure) + `specs/NNN-feature/` com requirements, design e tasks |
| **Complexo** | spec-anchored completo | Tudo do Médio + `planning/` (PRD, arquitetura, épicos, decisões) + `specs/` por capacidade + `changes/` com deltas + `archive/` |

Requisito de design: o usuário deve poder **subir de perfil** (Simples, Médio, Complexo) sem refazer o projeto.

## 7. Nome do produto

- **Groundwork** é o nome de trabalho em uso (o material enviado se chama GroundWork).
- Foi considerado também **Groundwork Studio** como nome completo. **O nome definitivo ainda não foi fechado.** Não presuma disponibilidade de domínio, repositório ou marca: isso nunca foi verificado.

## 8. Protótipo

Arquivo: `docs/prototipo.html` (HTML único, clicável, sem dependências externas).

- O dono do projeto quer o protótipo em **HTML para que o agente consiga "ver" a tela**. Abra e inspecione o arquivo em vez de depender de descrição.
- Contém: Home, telas de agente (com divisão em duas sessões), Git, Configurações (Aplicativo e Projeto), Novo projeto e terminal ocultável (atalho `Ctrl+'`).
- Os três wireframes originais (`1.png`, `2.png`, `3.png`) estão em `docs/GroundWork.zip` (referência visual de partida): paleta escura de tom quente com bordas em cinza-azulado, campos de entrada em formato de pílula e barra lateral de ícones à esquerda.
- **Limitações conhecidas do protótipo:** dados de exemplo, ícones de substituição (não são os logos reais), sem progresso de tasks, sem validação de estrutura, sem criação de arquivos pela árvore. Não foi testado em navegador ao ser entregue.

## 9. Suposições feitas no protótipo (não confirmadas)

Estas escolhas foram feitas para o protótipo funcionar. **Pergunte antes de tratá-las como decisão.**

1. A **casa** é o ícone de Início. O **quadrado destacado** do wireframe original foi removido porque seu significado não foi esclarecido.
2. O acesso às **Configurações** é um ícone de engrenagem no rodapé da barra lateral.
3. A lista de **tipos de SDD** é: Spec Kit, Kiro, OpenSpec, BMAD e "Groundwork".
4. A prévia da **estrutura** no novo projeto muda apenas com a complexidade, não com o tipo de SDD.
5. O painel de agente é desenhado como terminal. O que aparece para agentes sem CLI não foi definido.

## 10. Decisões em aberto

1. **Compatibilidade com formatos existentes:** leitura/importação de projetos `.kiro/`, `.specify/` + `specs/` e `openspec/` ainda não decidida. Formato próprio para projetos novos: decidido (ver seção 12).
2. **Nome definitivo** do produto.
3. **Layout de telas adicionais** além dos modos já listados.
4. **Como a "estrutura" é escolhida** na criação do projeto: lista separada ou derivada do tipo de SDD.
5. **Formato dos requisitos:** EARS (Kiro) ou Given/When/Then (OpenSpec).
6. **Integração com agentes:** além das sessões CLI, o app também dispara comandos específicos (gerar tasks, implementar etc.)? A execução de CLI de agente em sessão foi decidida (ver seção 12).
7. **Quais serão os próximos modos** da barra lateral, além dos listados.
8. **Funcionalidades de SDD ainda fora do protótipo:** progresso de tasks por feature, validação estrutural (por exemplo, requisito sem cenário), renomear/excluir itens pela árvore. Criação de pastas e arquivos pela árvore: decidida (ver seção 12).

## 11. Arquivos de referência

| Arquivo | Conteúdo |
|---|---|
| `docs/spec-knowledge.md` | Pesquisa sobre estruturas de SDD, comparativo e perfis Simples, Médio e Complexo |
| `docs/prototipo.html` | Protótipo clicável das telas |
| `docs/GroundWork.zip` (`1.png`, `2.png`, `3.png`) | Wireframes originais do dono do projeto |
| `docs/constitution.md` | Princípios e limites do projeto (SDD, perfil Médio) |
| `docs/steering/` | Contexto persistente do produto (product, tech, structure) |
| `docs/specs/` | Specs por feature/capacidade (MVP: `001-mvp`) |

## 12. Decisões adicionais (19/12/2026)

- **Formato próprio:** projetos novos usam `.groundwork/config.json` na raiz do projeto (decisão 10.1 resolvida para projetos novos; importação de formatos existentes segue em aberto).
- **Idioma dos templates:** português-BR (decisão 10.6 resolvida).
- **Git:** backend usa o binário `git` do sistema via Rust (`git` CLI).
- **Agentes:** CLI configurável por provedor (`claude`, `codex`, `opencode`). Comando ausente no PATH gera erro claro na sessão; sem chat próprio/API nesta etapa (decisão 10.3 resolvida para esta etapa).
- **Agente por projeto:** o `.groundwork/config.json` guarda o agente principal e a tela ativa (`active_mode`). Ambos são salvos automaticamente ao trocar de agente/tela e restaurados ao abrir o projeto.
- **Estado inicial sem projeto:** nenhum provedor vem habilitado, portanto a barra lateral não mostra abas de agente e o painel do agente principal exibe apenas "Selecione ou crie um projeto". Ao abrir/criar um projeto, o agente configurado é habilitado normalmente.
- **Criação pela árvore:** botão direito abre um menu com "Nova pasta" e "Novo arquivo Markdown". O item é criado dentro da pasta clicada; ao clicar em um arquivo, usa a pasta dele; em área vazia, usa a raiz. O nome é digitado em campo inline (Enter confirma, Esc cancela).
- **Pastas vazias:** aparecem na árvore mesmo sem arquivos Markdown. A resposta de abertura/criação de projeto inclui a lista de diretórios relativos.
- **Novo arquivo Markdown:** começa vazio. Se o nome digitado não terminar em `.md`, o app acrescenta a extensão. O arquivo criado é aberto automaticamente no editor.
- **Validação de nomes:** nomes vazios, com separadores de pasta, iguais a `.`/`..`, começando com ponto ou já existentes são recusados.
- **Salvamento manual:** `Ctrl+S` salva **somente o arquivo aberto no editor**, gravando o conteúdo atual via backend. Não há autosave nesta etapa.
- **Indicador de alterações:** arquivo com alterações não salvas recebe `*` no cabeçalho do editor; a barra de status mostra a quantidade de arquivos não salvos e, após o salvamento, a mensagem `Salvo: <arquivo>`.
- **Troca de arquivo:** edições não salvas são mantidas em memória por arquivo; voltar ao arquivo recupera essas edições.
- **Arquivo novo:** ao ser criado, já abre com o campo de edição do arquivo inteiro ativo e vazio.
- **Edição pela área do arquivo:** clicar em qualquer lugar da área do arquivo aberto abre o editor com o arquivo inteiro (não apenas a linha clicada). A prévia Markdown é atualizada ao vivo abaixo do campo; `Esc`, "Concluir" ou clique fora da área encerram a edição.
- **Mudanças externas:** backend observa a raiz do projeto com `notify` e emite evento para o frontend recarregar a árvore automaticamente. Se o arquivo aberto estiver limpo, seu conteúdo é recarregado do disco; se houver alterações não salvas, o buffer local é preservado e a barra de status avisa conflito. Arquivo removido fora do app limpa a seleção.
- **Troca de projeto/agente:** ao mudar a raiz do projeto, o terminal comum é reiniciado com o diretório da nova raiz; ao mudar apenas o agente principal, as sessões PTY de agente são encerradas e recriadas com o CLI correto e o terminal comum permanece.

## 13. Decisões sobre o painel Git (21/12/2026)

- **Largura:** o painel "Controle de versão" permanece com ~300px fixos; o layout foi redesenhado para caber nessa largura, sem scroll horizontal.
- **Componentes:** a UI do painel é dividida em `BranchSelector`, `SyncBar`, `Remotes`, `ChangesList`, `CommitBox`, `CommitHistory` e `GitFeedback`, sob `src/components/git/`. O estado de domínio continua no `App.tsx`.
- **Sincronização:** o frontend passa a usar o comando Rust de leitura `git_sync_state` (upstream, ahead/behind e hashes não enviados). Ele alimenta os indicadores ↑/↓, o botão principal contextual (Push → Pull → Fetch) e a marca de commits não enviados.
- **Descarte:** o comando Rust `git_discard` foi autorizado; atua no working tree (`restore --worktree` para versionados, `clean -f` para untracked) e é chamado somente após confirmação inline no frontend.
- **Histórico:** `git_log` mantém o campo `date` (AAAA-MM-DD) e passa a incluir `timestamp` ISO para datas relativas no frontend; a data absoluta aparece no tooltip.
- **Feedback:** a mensagem fixa no rodapé foi substituída por toast com `aria-live`. Sucesso some sozinho; erro permanece e oferece botão de copiar o texto do Git.
- **Remotes:** ficam em seção recolhível, fechada por padrão. As ações de sincronização ficam em um botão principal e um menu `⋯`, sem nova biblioteca de UI.

## 14. Decisões sobre estrutura e explorer (21/12/2026)

- **Separação config/SDD:** `.groundwork/` mantém apenas configuração do projeto (`config.json`). Os arquivos de spec/SDD de projetos novos ficam em `sdd/` na raiz do projeto.
- **Compatibilidade:** projetos antigos que ainda tenham markdown dentro de `.groundwork/` continuam sendo exibidos na árvore (compatibilidade de leitura; sem migração automática).
- **Indicadores na árvore:** arquivos com alterações locais não salvas mostram `*`; arquivos/pastas com mudanças Git mostram badge curto (`U` untracked, `M` modified, `A` added, `D` deleted, `R` renamed, `C` copied).
