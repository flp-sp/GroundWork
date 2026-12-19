# spec-knowledge.md

> Base de conhecimento sobre Spec-Driven Development (SDD) para o agente que constrói o app **Groundwork** (nome de trabalho, ainda não definitivo).
> Pesquisa feita em 19/12/2026. Itens marcados **[Fonte]** vêm de documentação pública; itens marcados **[Proposta]** são decisões de design deste projeto, não padrões da indústria.

---

## 1. Contexto do produto

Groundwork é um "VS Code para SDD":

- Editor e inspetor de projeto, estilo VS Code.
- Mostra **apenas arquivos de configuração e arquivos `.md`**. Código-fonte fica oculto.
- A edição de markdown é **live preview** (renderização dinâmica enquanto se edita).
- Foco em quem faz vibe coding e quer estrutura: a spec é o artefato principal, o código é consequência.

Este documento define **quais estruturas de pastas e arquivos** o app deve entender, gerar e navegar.

---

## 2. Conceitos centrais

**SDD**: a especificação escrita (não o prompt, não o código) é o artefato principal. O agente de IA planeja, quebra em tarefas e é validado contra ela.

### Níveis de rigor [Fonte: Thoughtworks / Martin Fowler]

| Nível | Significado | Spec após a entrega |
|---|---|---|
| **Spec-first** | Spec escrita antes do código, guia a tarefa | Pode ser descartada |
| **Spec-anchored** | Spec mantida e evoluída junto com o código | Vive no repositório, atualizada a cada mudança |
| **Spec-as-source** | Humanos só editam a spec; código é gerado | É a única coisa editada |

Observações:
- Quase todas as ferramentas atuais são spec-first. Poucas são spec-anchored. Só o Tessl tentou seriamente spec-as-source (hoje reposicionado como plataforma de skills/contexto).
- Erro comum: achar que escrever spec no início de cada feature já é spec-anchored. Spec-anchored exige custo real para deixar a spec desatualizada.
- Críticas relevantes (Kent Beck, Martin Fowler, jan/2026): escrever a spec inteira antes de implementar é rígido demais. O nível do meio (spec-anchored, spec viva) é considerado o mais defensável.
- **Groundwork alvo: spec-first (Simples) até spec-anchored (Médio e Complexo).** Spec-as-source está fora do escopo.

### A tríade que todas as ferramentas compartilham

1. **O quê** (requisitos, critérios de aceite)
2. **Como** (design, arquitetura)
3. **Passos** (tasks, checklist de implementação)

Elas variam em duas coisas: quanto **contexto global** existe (princípios, steering) e se a spec **sobrevive** depois da entrega.

---

## 3. Estruturas de referência

### 3.1 GitHub Spec Kit

Fluxo: `constitution.md` → `spec.md` → `plan.md` → `tasks.md` → implementação.

Comandos de slash: `/speckit.constitution`, `/speckit.specify`, `/speckit.plan`, `/speckit.tasks`, `/speckit.implement`. Há também `/speckit.analyze` (verifica consistência entre specs, plano, tasks e constitution).

Estrutura em disco:

```
projeto/
├── .github/
│   ├── agents/
│   └── prompts/
├── .specify/
│   ├── memory/
│   │   └── constitution.md
│   ├── scripts/
│   └── templates/
│       ├── spec-template.md
│       ├── plan-template.md
│       ├── tasks-template.md
│       └── agent-file-template.md
└── specs/
    └── 001-nome-da-feature/
        ├── spec.md
        ├── plan.md
        └── tasks.md
```

Ideia-chave: a **constitution** guarda princípios inegociáveis do projeto e vale para todas as features. Features são numeradas (`001-`, `002-`...). O `tasks.md` é organizado em fases (ex.: Phase 1: Foundation).

### 3.2 Kiro (AWS)

Fluxo: requisitos → design → tasks → implementação, com revisão humana em cada fase.

Estrutura em disco:

```
projeto/
└── .kiro/
    ├── steering/
    │   ├── product.md      # visão, usuários, objetivos
    │   ├── tech.md         # stack, bibliotecas, padrões
    │   └── structure.md    # organização do código
    └── specs/
        └── nome-da-feature/
            ├── requirements.md
            ├── design.md
            └── tasks.md
```

Detalhes:
- `requirements.md`: user stories com critérios de aceite no formato **EARS** (when / then / the system shall).
- `design.md`: arquitetura, componentes, fluxo de dados, diagramas de sequência.
- `tasks.md`: passos de implementação; pode ter grafo de dependências agrupando tarefas paralelas.
- **Steering files** são markdown com contexto persistente (padrões, bibliotecas, regras de segurança). Modo de inclusão padrão: sempre incluídos. Existem steering customizados além dos três padrão.
- Dois workflows: **requirements-first** (comportamento primeiro) e **design-first** (arquitetura primeiro, requisitos derivados).

### 3.3 OpenSpec

Duas áreas: `specs/` (verdade atual do sistema) e `changes/` (modificações propostas). Ao arquivar uma mudança, seus **deltas são mesclados** na verdade atual. É a estrutura mais adequada a projetos longevos e a código existente (brownfield).

```
openspec/
├── project.md                  # convenções do projeto
├── specs/                      # o que JÁ ESTÁ construído, por capacidade
│   ├── auth/
│   │   └── spec.md
│   └── ui/
│       └── spec.md
└── changes/
    ├── add-dark-mode/          # id: kebab-case, começa com verbo
    │   ├── .openspec.yaml      # metadados (opcional)
    │   ├── proposal.md         # por quê, o quê, impacto
    │   ├── design.md           # como (opcional)
    │   ├── tasks.md            # checklist
    │   └── specs/              # DELTAS
    │       └── ui/
    │           └── spec.md
    └── archive/                # mudanças concluídas
```

Convenções:
- `proposal.md`: seções **Why**, **What Changes** (marcar breaking changes), **Impact** (specs e código afetados).
- Deltas em `specs/<capacidade>/spec.md` usam as seções `## ADDED Requirements`, `## MODIFIED Requirements`, `## REMOVED Requirements`.
- Cada requisito tem ao menos um `#### Scenario:`.
- Uma pasta de delta por capacidade afetada.
- `tasks.md` é checklist numerado (`- [ ] 1.1 ...`).
- Ciclo: proposta → validar → implementar → arquivar.

### 3.4 BMAD Method

Método orientado a papéis (Analyst, PM, Architect, PO/SM, Dev, QA), inspirado em Scrum. É o mais pesado e o mais completo.

Fluxo (v6): brief/pesquisa → **PRD** → UX → **arquitetura** → **épicos e stories** (depois da arquitetura, porque as decisões técnicas afetam a divisão do trabalho) → check de prontidão → sprint → stories → implementação → retrospectiva.

Estrutura em disco (v6):

```
projeto/
├── _bmad/                              # instalação do método
├── _bmad-output/
│   ├── planning-artifacts/             # PRD, arquitetura, épicos/stories, UX, pesquisa
│   └── implementation-artifacts/       # sprint plan, story files, retrospectivas
└── docs/
```

Estrutura clássica (v4), ainda comum:

```
docs/
├── prd.md
├── architecture.md
├── prd/                    # PRD "fatiado" (sharded)
│   ├── index.md
│   └── epic-1-nome.md
├── architecture/
│   ├── index.md
│   ├── tech-stack.md
│   └── unified-project-structure.md
├── epics/
├── stories/
└── qa/
    ├── assessments/
    └── gates/
```

Trilhas por tamanho:
- Pequeno (cerca de 1 a 15 stories): trilha enxuta, tech-spec.
- Médio e grande (de 10 a mais de 50 stories): PRD + arquitetura (+ UX).
- Enterprise (30+ stories, compliance, multi-tenant): acrescenta segurança e DevOps.

Conceito útil: **sharding**: quebrar PRD e arquitetura grandes em arquivos menores (`index.md` + um arquivo por seção/épico) para caber no contexto do agente.

---

## 4. Comparativo rápido

| Aspecto | Spec Kit | Kiro | OpenSpec | BMAD |
|---|---|---|---|---|
| Contexto global | `constitution.md` | `steering/` (product, tech, structure) | `project.md` | PRD + arquitetura |
| Unidade de trabalho | `specs/NNN-feature/` | `specs/feature/` | `changes/id/` | épico → story |
| Artefatos por unidade | spec, plan, tasks | requirements, design, tasks | proposal, design, tasks, deltas | story files |
| Spec sobrevive? | parcial | parcial | **sim (fonte de verdade)** | docs de planejamento sim |
| Melhor para | features novas | features com revisão por fase | projetos longos, brownfield | produtos grandes, times |
| Peso do processo | médio | médio | leve a médio | alto |

---

## 5. Perfis do Groundwork [Proposta]

> Estes três perfis são uma **síntese** das estruturas acima. Não são um padrão externo. A pasta raiz `.groundwork/` é provisória e depende da decisão da seção 7.

### 5.1 Simples — spec-first, 1 a 3 features

Quando usar: protótipo, projeto pessoal, ferramenta pequena, poucas features.

```
.groundwork/
├── project.md          # contexto + regras em um único arquivo
└── specs/
    └── 001-login/
        ├── spec.md     # o quê + critérios de aceite + notas de design
        └── tasks.md    # checklist
```

Regras:
- Sem `design.md` separado: design vira uma seção dentro de `spec.md`.
- A spec pode ser descartada ao concluir a feature.
- Inspirado em Spec Kit e Kiro, enxuto.

### 5.2 Médio — spec-anchored leve, produto com várias features

Quando usar: produto real, uma pessoa ou time pequeno, várias features ao longo do tempo.

```
.groundwork/
├── constitution.md     # princípios inegociáveis
├── steering/
│   ├── product.md
│   ├── tech.md
│   └── structure.md
└── specs/
    └── 001-login/
        ├── requirements.md
        ├── design.md
        └── tasks.md
```

Regras:
- Steering é carregado como contexto em toda feature.
- A trinca requirements, design e tasks por feature.
- As specs permanecem no repositório e são atualizadas quando a feature muda.
- Inspirado em Kiro + Spec Kit.

### 5.3 Complexo — spec-anchored completo, produto grande ou vários times

Quando usar: produto grande, longa vida, várias equipes, necessidade de rastreabilidade ou compliance.

```
.groundwork/
├── project.md
├── constitution.md
├── steering/                  # product, tech, structure + customizados
├── planning/
│   ├── prd.md
│   ├── architecture.md
│   ├── epics.md
│   └── decisions/             # ADRs: registro do porquê das decisões
├── specs/                     # verdade atual, por capacidade
│   ├── auth/spec.md
│   └── billing/spec.md
├── changes/                   # propostas em andamento
│   └── add-2fa/
│       ├── proposal.md
│       ├── design.md
│       ├── tasks.md
│       └── specs/auth/spec.md # delta (ADDED / MODIFIED / REMOVED)
└── archive/
```

Regras:
- Planejamento (PRD, arquitetura, épicos) vem do BMAD.
- Verdade atual por capacidade + deltas vem do OpenSpec.
- `decisions/` (ADRs) é adição própria.
- Documentos grandes devem ser fatiados (sharding) em arquivos menores com `index.md`.

### 5.4 Como escolher o perfil

| Sinal | Perfil |
|---|---|
| 1 a 3 features, projeto descartável ou pessoal | Simples |
| Várias features, produto que vai evoluir | Médio |
| Muitas capacidades, vários times, projeto longo, código existente | Complexo |

Migração: o usuário deve poder subir de perfil sem refazer nada (Simples → Médio → Complexo). Cada perfil é um superconjunto do anterior em conceitos (contexto global, trinca por feature, verdade atual + mudanças).

---

## 6. Implicações para o app

Com base nas estruturas acima, o app deve:

1. **Templates por perfil**: ao criar o projeto, o usuário escolhe Simples, Médio ou Complexo e o app gera pastas e arquivos-modelo.
2. **Navegação por fase**: o inspetor agrupa por Steering, Specs, Changes e Planning, em vez de mostrar uma árvore crua.
3. **Progresso de tasks**: `tasks.md` são checklists (`- [ ]` / `- [x]`). O app calcula e mostra o avanço por feature.
4. **Validação estrutural**: checar que cada feature tem os arquivos esperados e que cada requisito tem cenário (no estilo OpenSpec).
5. **Live preview** em todos os `.md`, com atenção a: checkboxes, tabelas, blocos de código, diagramas (mermaid) e frontmatter.
6. **Arquivos visíveis**: `.md` e configuração (`.yaml`, `.yml`, `.json`, `.toml`). Todo o resto fica oculto.
7. **Compatibilidade** (ver decisão abaixo): reconhecer `.kiro/`, `.specify/` + `specs/` e `openspec/` como formatos legíveis.

---

## 7. Decisões em aberto

1. **Compatibilidade vs formato próprio.**
   - Compatível: abre projetos Kiro, Spec Kit e OpenSpec existentes (adoção rápida).
   - Próprio (`.groundwork/`): mais liberdade de recursos.
   - Possível meio-termo: formato próprio por padrão + leitura/importação dos formatos existentes.
2. **Nome definitivo** do produto (candidato atual: Groundwork / Groundwork Studio).
3. **Idioma dos templates** (português, inglês ou configurável).
4. **Integração com agentes**: o app só edita as specs, ou também dispara comandos (ex.: gerar tasks, implementar)?
5. **Formato de requisitos**: adotar EARS por padrão (Kiro) ou cenários Given/When/Then (OpenSpec)?

---

## 8. Fontes

- GitHub Spec Kit: https://github.com/github/spec-kit
- Spec Kit na prática (Microsoft Learn): https://learn.microsoft.com/en-us/training/modules/spec-driven-development-github-spec-kit-enterprise-developers/3-examine-github-spec-kit
- Kiro: https://kiro.dev
- Kiro, tutorial AWS: https://builder.aws.com/content/3Lza1kaz2WAzNe0FAOgi6hfpsFC/spec-driven-development-with-kiro-planning-a-small-feature-from-a-spec
- OpenSpec: https://github.com/Fission-AI/OpenSpec
- OpenSpec, conceitos: https://raw.githubusercontent.com/Fission-AI/OpenSpec/main/docs/concepts.md
- BMAD Method: https://github.com/bmad-code-org/BMAD-METHOD
- BMAD, getting started: https://www.mintlify.com/bmad-code-org/BMAD-METHOD/tutorials/getting-started
- Birgitta Böckeler (Thoughtworks), Kiro vs Spec Kit vs Tessl: https://martinfowler.com/articles/exploring-gen-ai/sdd-3-tools.html
- Níveis de rigor (paper): https://arxiv.org/abs/2602.00180
- IBM, o que é SDD: https://www.ibm.com/think/topics/spec-driven-development