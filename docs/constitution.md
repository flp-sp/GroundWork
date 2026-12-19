# Constitution — Groundwork

> Princípios e limites do projeto. Este documento vale para todo o trabalho no repositório.
> Perfil SDD: **Médio** (spec-anchored leve). Idioma da documentação: pt-BR.

## Princípios

1. **A spec é o artefato principal.** O código é consequência. Decisões de produto e comportamento vivem em `docs/` (steering + specs), não apenas no código ou no chat.
2. **Não inferir.** Se algo não estiver registrado em `AGENTS.md` ou em `docs/`, perguntar antes de implementar. Separar decisão de suposição/pendência.
3. **O app mostra apenas Markdown e arquivos de configuração.** Código-fonte do projeto aberto pelo usuário não é exibido na UI do produto.
4. **Edição Markdown live preview, no estilo Obsidian.** Renderização em tempo real enquanto se edita.
5. **Desktop-first com Tauri v2.** Backend em Rust, frontend em WebView (React + Vite + TypeScript). Ver risco de compatibilidade de terminal/CLIs (seção Riscos).
6. **CLI-first para agentes, quando possível.** Provedores previstos: Claude, OpenAI (Codex), OpenCode. O que a UI mostra deve vir do que cada agente realmente expõe.
7. **Duas camadas de configuração, sem misturar.** App (global): provedores habilitados. Projeto: agente principal, tipo de SDD, complexidade.
8. **Evolução de complexidade sem refazer o projeto.** O usuário deve poder subir de perfil (Simples → Médio → Complexo).

## Convenções de trabalho

- Documentação do produto/specs: **pt-BR**.
- Código, nomes de variáveis/funções, comentários de código e mensagens de commit: **inglês**.
- Commits locais conforme solicitado; **não dar push** sem pedido explícito.
- Não criar arquivos/funcionalidades não pedidos; não adicionar dependências sem necessidade clara.

## Riscos / pontos de atenção registrados

- **Terminal embutido + CLIs de agentes dentro do Tauri/WebView**: compatibilidade e integração precisam ser validadas (PTY, spawn de processos, streaming de saída, sinais).
- **Agentes sem CLI** (ex.: Codex, conforme ressalva registrada): ainda sem decisão de tratamento.

## Fora de escopo (decidido)

- **Spec-as-source** (código gerado exclusivamente a partir da spec) está fora do escopo.

## Pendências (não decidir por inferência)

As decisões em aberto estão listadas em `AGENTS.md` (seção 10) e devem ser resolvidas antes de implementar o comportamento correspondente.
