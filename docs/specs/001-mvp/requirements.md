# 001-MVP — Requirements

> Escopo confirmado: **o que está no protótipo** (`docs/prototipo.html`). Itens não presentes no protótipo/decisões ficam como pendência (não inferidos).
> Formato de requisitos (EARS vs Given/When/Then): **pendente** (AGENTS.md #10.5). Aqui usamos formato neutro.

## Objetivo

Entregar a base do app desktop Groundwork com as telas/modos do protótipo, focando em navegação e estrutura de UI, para evoluir depois com integrações reais.

## Escopo (MVP)

### R1 — Shell do app
- O app abre como aplicativo desktop (Tauri v2).
- Layout base: barra lateral de ícones (modos) + área de trabalho + barra de status.
- Tema escuro (conforme protótipo). Tema claro: pendente.

### R2 — Barra lateral / modos
- Modos visíveis no protótipo: Home, Claude, OpenAI, OpenCode, Git, Configurações.
- Ícones de agentes (Claude/OpenAI/OpenCode) só aparecem se o provedor estiver habilitado nas configurações do aplicativo.
- Por padrão, sem projeto aberto, nenhum provedor vem habilitado e a barra lateral não mostra abas de agente.
- Pode haver mais modos no futuro (não definir agora).

### R3 — Home
- Exibe árvore de arquivos com **todos os arquivos Markdown** e **todas as pastas** do projeto (inclusive vazias).
- Permite criar pastas e arquivos Markdown pela árvore usando o menu de botão direito (decisão em `AGENTS.md` §12).
- Mudanças externas feitas no sistema de arquivos (por exemplo, pelo terminal) atualizam a árvore automaticamente.
- Exibe editor Markdown com **live preview em tempo real** (estilo Obsidian).
- Exibe painel do agente principal (agente escolhido nas configurações do projeto); sem projeto, exibe apenas "Selecione ou crie um projeto".
- Exibe terminal normal na área inferior (ocultável).

### R4 — Editor Markdown
- Edita arquivos Markdown com renderização live preview enquanto digita.
- Salvamento é manual: `Ctrl+S` grava somente o arquivo aberto no editor (decisão em `AGENTS.md` §12).
- Arquivo com alterações não salvas é indicado com `*` no cabeçalho e aviso na barra de status; após salvar, a barra confirma o arquivo salvo.
- Ao trocar de arquivo, edições não salvas permanecem em memória por arquivo.
- Arquivo criado pela árvore abre diretamente no modo de edição; clicar em qualquer parte da área do arquivo aberto abre o editor com o arquivo inteiro, com prévia Markdown atualizada ao vivo abaixo do campo.
- No MVP, o alvo é reproduzir a experiência do protótipo (visual/fluxo). Detalhes de parsing/comportamentos avançados: pendente.

### R5 — Telas de agente
- Uma tela por provedor (Claude, OpenAI, OpenCode), versão expandida do agente.
- Mostra painel de informações do agente (grupos do protótipo: Tokens, Info, MCPs) com dados reais quando disponíveis; no MVP pode usar estado vazio/mock claramente identificado.
- Sem projeto aberto, não há sessão de agente; as telas de agente exibem "Selecione ou crie um projeto".
- Ao abrir um projeto com agente principal diferente, a sessão do agente é recriada com o CLI correspondente.
- Permite dividir a tela em duas sessões.
- As duas sessões podem ser de agentes diferentes.
- Na divisão, o painel de informações fica oculto (comportamento do protótipo).

### R6 — Terminal
- Terminal comum, separado dos agentes.
- Fica no canto inferior da área de trabalho, acessível a qualquer momento.
- Pode ser ocultado/exibido (atalho de referência no protótipo: `Ctrl+'`).
- Compatibilidade real com shell/PTY no Tauri: validação técnica necessária.
- Ao abrir ou trocar de projeto, o terminal é reiniciado já no diretório da raiz do projeto; trocar apenas o agente não reinicia o terminal.

### R7 — Git
- Tela de gerenciamento de versionamento estilo VS Code.
- Mostra alterações, campo de mensagem de commit e área de diff (conforme protótipo).
- Integração Git real: escopo técnico a detalhar no design (MVP pode começar com UI + leitura de estado).

### R8 — Configurações
- **Aplicativo (global):** habilitar/desabilitar provedores (Claude, OpenAI, OpenCode).
- **Projeto:** agente principal, tipo de SDD, complexidade.
- Separação das duas camadas deve ser clara na UI.

### R9 — Novo projeto
- Fluxo para definir: agente primário, tipo de SDD, estrutura, complexidade.
- A relação "estrutura" x "tipo de SDD" está pendente (AGENTS.md #10.4); no MVP manter comportamento do protótipo (estrutura varia com complexidade) e registrar como suposição do protótipo.

## Fora de escopo (MVP)

- Mostrar/editar código-fonte do projeto aberto.
- Spec-as-source.
- Integração real completa com todos os CLIs de agentes (além do necessário para validar arquitetura).
- Progresso de tasks por feature e validação estrutural (pendências do protótipo). Criação de pastas/arquivos pela árvore: decidida e implementada.
- Formato próprio definitivo de config (`.groundwork/` etc.) — decisão pendente.

## Critérios de aceite (alto nível)

- Todas as telas/modos do protótipo são navegáveis no app.
- Home mostra árvore Markdown + editor live preview + painel de agente + terminal ocultável.
- Configurações separam App vs Projeto.
- Ícones de agente respeitam provedores habilitados.
- Nenhuma funcionalidade fora do escopo é inferida como decidida.
