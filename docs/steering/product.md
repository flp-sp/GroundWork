# Steering — Produto

> Contexto persistente do produto. Baseado em `AGENTS.md` e no protótipo (`docs/prototipo.html`).

## Visão

**Groundwork** (nome de trabalho) é um "VS Code voltado para SDD" (Spec-Driven Development): um editor/inspetor de projeto onde a **spec é o artefato principal**, não o código.

## Público

- Pessoas que fazem vibe coding e querem estrutura.
- Usuários que trabalham com agentes de IA e precisam organizar requisitos/design/tasks.

## Proposta de valor

- Tornar specs (Markdown) o centro do fluxo.
- Mostrar apenas o que é relevante para SDD: arquivos Markdown e arquivos de configuração.
- Integrar o trabalho com agentes (Claude/OpenAI/OpenCode) no contexto do projeto.

## Modos / telas (decididos)

Barra lateral de ícones seleciona o modo. **Podem existir mais modos no futuro**.

1. **Home**
   - Árvore de arquivos (mostra todos os arquivos Markdown do projeto).
   - Editor Markdown com live preview.
   - Painel do agente principal (um único agente: o escolhido nas configurações do projeto).
   - Terminal normal.

2. **Telas de agente (Claude, OpenAI, OpenCode)**
   - Versão expandida do agente.
   - Ícone só aparece se o provedor estiver habilitado nas configurações do aplicativo.
   - Painel de informações com tudo que for possível obter do agente (protótipo mostra grupos: Tokens, Info, MCPs — valores de exemplo).
   - Possível dividir a tela em duas sessões; sessões podem ser de agentes diferentes.
   - Na divisão, o painel de informações fica oculto (comportamento do protótipo atual).

3. **Git**
   - Gerenciamento de versionamento no estilo VS Code (alterações, mensagem de commit, diff).

4. **Terminal comum**
   - Terminal normal, separado dos agentes.
   - Canto inferior da área de trabalho, acessível a qualquer momento.
   - Ocultável (como no VS Code). Atalho no protótipo: `Ctrl+'`.

5. **Configurações / Novo projeto**
   - Configurações do aplicativo: provedores habilitados.
   - Configurações do projeto: agente principal, tipo de SDD, complexidade.
   - Novo projeto: agente primário, tipo de SDD, estrutura, complexidade.

## Comportamentos importantes

- Edição de Markdown em **live preview em tempo real** (estilo Obsidian).
- Árvore mostra **todos os arquivos Markdown** do projeto.
- O app **não mostra código-fonte**.

## Fora do MVP / pendências

- Nome definitivo do produto (Groundwork é nome de trabalho).
- Compatibilidade/formato próprio vs formatos existentes (`.kiro/`, `.specify/`, `openspec/`).
- Tratamento de agentes sem CLI.
- Formato de requisitos (EARS vs Given/When/Then).
- Idioma dos templates.
- Integração de comandos dos agentes (gerar tasks/implementar) vs apenas edição.
- Próximos modos da barra lateral.
- Funcionalidades fora do protótipo: progresso de tasks por feature, validação estrutural, criação de arquivos pela árvore.
- Tema claro (não decidido; protótipo é escuro).
