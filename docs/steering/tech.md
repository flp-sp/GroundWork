# Steering — Técnica

> Contexto técnico persistente. Apenas decisões confirmadas + riscos registrados.

## Stack (decidida)

- **Desktop:** Tauri v2
- **Backend:** Rust (lado Tauri)
- **Frontend:** React + Vite + TypeScript
- **WebView:** a do Tauri (renderização da UI)
- **Package manager:** pnpm
- **Nome de pacote (trabalho):** `groundwork`

## Decisões de linguagem

- Código, nomes de variáveis/funções, comentários de código e mensagens de commit: **inglês**.
- Documentação/specs: **pt-BR**.

## Riscos / validações necessárias

- **Terminal embutido e CLIs de agentes:** validar como o Tauri (Rust) vai prover PTY/spawn/streaming de saída/sinais para:
  - terminal comum (shell do usuário);
  - sessões de agentes CLI (Claude/OpenAI/OpenCode, quando aplicável).
  - Este é o principal risco técnico registrado desde a decisão anterior e continua válido.
- **Agentes sem CLI** (ex.: Codex, ressalva registrada): estratégia técnica pendente (chat próprio, API, outro).

## Restrições de produto com impacto técnico

- UI deve exibir apenas arquivos **Markdown** e **configuração** do projeto aberto (não código-fonte).
- Editor Markdown: live preview em tempo real estilo Obsidian.
- Suporte a múltiplas sessões de agente e split view (duas sessões, possivelmente agentes diferentes).

## Não decidido / não inferir

- Bibliotecas específicas (editor Markdown, terminal/xterm/PTY, state management, etc.).
- Estratégia de testes.
- Estratégia de packaging/distribuição.
- Estrutura interna de módulos do frontend/Rust além do padrão do template Tauri.
- Integração real com CLIs (protocolo, parsing, streaming).
- Formato de configuração do app/projeto no disco.
