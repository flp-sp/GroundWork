# Groundwork

> Nome de trabalho para um editor/inspetor de projetos voltado a **SDD (Spec-Driven Development)**.

O Groundwork é um aplicativo desktop onde a **spec é o artefato principal**, não o código-fonte. A interface mostra apenas arquivos Markdown e arquivos de configuração do projeto aberto, com edição e prévia em tempo real.

## Status

MVP em desenvolvimento. A base já roda com Tauri v2, React, Vite, TypeScript e Rust, integrando árvore de arquivos, editor Markdown, terminal PTY, Git e sessões de agentes via CLI.

## Stack

- **Desktop:** Tauri v2
- **Backend:** Rust
- **Frontend:** React + Vite + TypeScript
- **Terminal:** PTY real via `portable-pty`, renderizado com xterm.js
- **Gerenciador de pacotes:** pnpm

Código e commits usam inglês; documentação e specs usam português-BR.

## Pré-requisitos

- Node.js e pnpm
- Toolchain Rust (`rustc`/`cargo`)
- Dependências do sistema exigidas pelo Tauri v2 (no Linux, inclui GTK/WebKitGTK)
- `git` disponível no `PATH` para os recursos de versionamento
- Opcional: CLIs de agente (`claude`, `codex`, `opencode`) para as sessões de agente

## Como executar

```bash
pnpm install
pnpm tauri dev
```

A janela abre maximizada. O frontend também pode ser servido isoladamente com `pnpm dev` em `http://localhost:1420`, mas as integrações com sistema de arquivos, Git e PTY dependem do Tauri.

## Build e checagem

```bash
pnpm run build
cd src-tauri && cargo check
```

Para gerar o bundle desktop:

```bash
pnpm tauri build
```

## O que já funciona

- Abrir ou criar projetos; projetos novos usam `.groundwork/config.json` na raiz.
- Estruturas SDD nos perfis **Simples**, **Médio** e **Complexo**, com templates em pt-BR.
- Árvore com todos os arquivos Markdown e pastas, inclusive vazias.
- Criação de pastas e arquivos Markdown pelo menu de botão direito.
- Atualização automática da árvore quando o sistema de arquivos muda fora do app.
- Editor Markdown: clicar em qualquer parte da área do arquivo abre o editor com o arquivo inteiro; a prévia é atualizada ao vivo abaixo do campo.
- `Ctrl+S` salva somente o arquivo aberto; alterações não salvas são indicadas e preservadas ao trocar de arquivo.
- Terminal comum ocultável (`Ctrl+'`) que acompanha a raiz do projeto aberto.
- Git real via binário do sistema: status, diff e commit.
- Agentes CLI configuráveis por provedor; o agente principal e a tela ativa são restaurados por projeto.
- Configurações separadas em duas camadas: **Aplicativo** (provedores habilitados) e **Projeto** (agente principal, SDD e complexidade).
- Por padrão, sem projeto aberto, nenhuma aba de agente aparece e o painel principal mostra apenas “Selecione ou crie um projeto”.

## Estrutura

| Caminho | Conteúdo |
|---|---|
| `src/App.tsx` | Estado da UI, editor, árvore, Git, watcher e sessões PTY |
| `src/components/PtyView.tsx` | Terminal xterm.js por sessão |
| `src/lib/` | Wrappers Tauri, stream de PTY e chamadas de projeto/Git/Markdown |
| `src/styles.css` | Layout, painéis redimensionáveis e tema escuro |
| `src-tauri/src/lib.rs` | Comandos Rust, Git, PTY e observador de arquivos |
| `src-tauri/src/templates.rs` | Templates SDD por complexidade |
| `docs/prototipo.html` | Protótipo clicável das telas |
| `docs/spec-knowledge.md` | Pesquisa sobre estruturas SDD e perfis adotados |
| `docs/specs/001-mvp/` | Requisitos, design e tarefas do MVP |
| `AGENTS.md` | Decisões registradas e pendências do produto |

## Decisões e pendências

As decisões confirmadas e as pendências estão em `AGENTS.md`. Entre os pontos ainda em aberto estão: nome definitivo, importação de formatos `.kiro/`, `.specify/` e `openspec/`, modos adicionais da barra lateral, escolha da estrutura na criação do projeto, formato dos requisitos (EARS ou Given/When/Then) e funcionalidades ainda fora do protótipo, como progresso de tasks e validação estrutural.

## Licença

GPL-3.0-only. Veja `LICENSE`.
