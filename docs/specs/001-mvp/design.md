# 001-MVP — Design

> Design de alto nível para o MVP. Detalhes não decididos ficam explícitos como pendentes.

## Visão de arquitetura

Aplicação desktop **Tauri v2**:

- **Frontend (WebView / React + TS + Vite):** UI, navegação entre modos, editor Markdown, painéis, estado de tela.
- **Backend (Rust / Tauri commands):** acesso a sistema de arquivos, execução de processos (shell/CLIs), integração Git, leitura/escrita de configurações. (Mecanismos exatos pendentes.)

Motivação de design: manter a UI web (boa para renderização Markdown) com backend nativo em Rust.

## Mapeamento do protótipo para componentes (conceitual)

- **AppShell**: barra lateral + área principal + status bar.
- **Sidebar/Nav**: modos (Home, Claude, OpenAI, OpenCode, Git, Config) com visibilidade condicionada por config do app.
- **HomeView**: FileTree + MarkdownEditor + AgentPanel + TerminalPanel.
- **AgentView**: AgentSessionPane(s) + AgentInfoPanel; suporta split (2 sessões, agentes possivelmente diferentes).
- **GitView**: Changes list + Commit box + Diff view.
- **SettingsView**: AppSettings + ProjectSettings.
- **NewProjectView**: formulário (agente primário, tipo SDD, estrutura, complexidade).
- **TerminalPanel**: painel inferior reutilizável, show/hide.

> Nomes de componentes são ilustrativos; a estrutura real deve seguir o template Tauri e ser ajustada na implementação.

## Fluxos principais

1. **Navegação por modo:** usuário clica ícone na barra lateral -> área principal troca de view.
2. **Home:** selecionar arquivo Markdown na árvore -> abrir no editor -> editar com live preview.
3. **Agente:** abrir tela do provedor -> interagir com sessão; opcionalmente dividir em 2 sessões.
4. **Terminal:** alternar visibilidade em qualquer modo.
5. **Config:** alterar provedores habilitados (app) e agente principal/tipo/complexidade (projeto).
6. **Novo projeto:** preencher escolhas e criar estrutura (criação real de arquivos/estrutura: detalhar quando decidido).

## Dados / configuração (pendente)

Decisão pendente: formato/local de persistência.
- Config do app (global): provedores habilitados.
- Config do projeto: agente principal, tipo SDD, complexidade.

Enquanto não decidido, o MVP pode usar estado em memória para validar UI (marcar como temporário).

## Integrações (pendentes / por validar)

- **Terminal/PTY:** como o backend Rust expõe PTY e streaming para o frontend (risco principal).
- **CLIs de agentes:** spawn, captura de stdout/stderr, eventos, modelo de sessão. CLI-first quando possível.
- **Agentes sem CLI:** estratégia pendente (AGENTS.md #10.3).
- **Git:** usar `git` CLI via backend Rust ou biblioteca; definir no início da implementação.

## Riscos técnicos

- Terminal/CLI dentro de Tauri/WebView (alto impacto).
- Editor Markdown live preview com boa UX (precisa seleção de abordagem; lib não decidida).
- Parsing de informações reais de agentes (tokens/MCPs/info) varia por provedor.

## Decisões explicitamente não tomadas aqui

- Biblioteca de editor Markdown.
- Biblioteca/implementação de terminal.
- Formato de requisitos (EARS/GWT).
- Formato de config em disco.
- Importação de formatos externos (`.kiro/`, `.specify/`, `openspec/`).
