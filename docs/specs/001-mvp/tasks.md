# 001-MVP — Tasks

> Tarefas derivadas do protótipo e das decisões confirmadas. Ordem sugerida; ajustar conforme validações técnicas.
> Status: `[ ]` pendente, `[x]` concluído.

## A. Base do repositório (SDD)
- [x] Criar estrutura SDD perfil Médio em `docs/` (constitution, steering, specs/001-mvp).
- [x] Atualizar `AGENTS.md` com decisão Tauri e caminhos corrigidos.
- [x] Mover `GroundWork.zip` para `docs/`.

## B. Scaffold técnico (Tauri)
- [ ] Gerar scaffold Tauri v2 + React + Vite + TypeScript (pnpm, nome `groundwork`).
- [ ] Ajustar metadados (name/license) conforme decisão.
- [ ] Confirmar que o app abre em modo dev (`pnpm tauri dev`) no ambiente alvo. (validação)

## C. Shell da UI (protótipo)
- [ ] Implementar layout base (sidebar + área principal + status bar) com tema escuro.
- [ ] Implementar navegação entre modos (Home, Claude, OpenAI, OpenCode, Git, Configurações).
- [x] Implementar visibilidade de ícones de agente conforme config do app (estado inicial: nenhum ícone de agente).

## D. Home
- [ ] Implementar árvore de arquivos Markdown (leitura do projeto aberto).
- [x] Criar pastas e arquivos Markdown pela árvore (menu de botão direito, nome inline).
- [x] Atualizar a árvore automaticamente quando o sistema de arquivos muda fora do app.
- [x] Preservar edições não salvas ao trocar de arquivo e abrir o arquivo inteiro para edição em qualquer clique na área do documento, com prévia ao vivo.
- [ ] Implementar editor Markdown com live preview (abordagem/lib a definir).
- [x] Salvar manualmente o arquivo aberto com `Ctrl+S` e indicar alterações pendentes.
- [x] Mostrar "Selecione ou crie um projeto" no painel do agente principal enquanto não há projeto.
- [ ] Implementar painel do agente principal (UI).
- [ ] Implementar terminal inferior ocultável (UI + atalho `Ctrl+'`).
- [x] Reiniciar o terminal com o diretório da raiz ao abrir ou trocar de projeto.

## E. Telas de agente
- [ ] Implementar view de agente (Claude/OpenAI/OpenCode) reutilizando componente.
- [x] Recriar a sessão do agente ao trocar de projeto ou de agente principal.
- [x] Não criar sessão de agente sem projeto e mostrar "Selecione ou crie um projeto" nas telas de agente.
- [ ] Implementar painel de info (Tokens/Info/MCPs) com estado vazio/mock identificado.
- [ ] Implementar split de 2 sessões (agentes possivelmente diferentes); ocultar info no split.

## F. Git
- [ ] Implementar UI de alterações + mensagem de commit + diff (conforme protótipo).
- [ ] Integrar leitura de status/diff Git via backend (escopo mínimo a definir).

## G. Configurações e Novo projeto
- [ ] Implementar Configurações do Aplicativo (provedores habilitados).
- [ ] Implementar Configurações do Projeto (agente principal, tipo SDD, complexidade).
- [ ] Implementar fluxo Novo projeto (agente primário, tipo SDD, estrutura, complexidade).

## H. Validações técnicas (risco)
- [ ] Validar estratégia de terminal/PTY no Tauri (shell e CLIs).
- [ ] Validar estratégia de integração CLI-first por provedor (Claude/OpenAI/OpenCode).
- [ ] Definir tratamento para agentes sem CLI (decisão pendente).

## Pendências que bloqueiam tarefas específicas
- Formato de config em disco (App/Projeto) — bloqueia persistência real.
- Biblioteca de editor Markdown / terminal — bloqueia implementação D.
- Estratégia de agentes sem CLI — bloqueia integração completa em E/H.
- Definição "estrutura" vs "tipo de SDD" no novo projeto — bloqueia G.
