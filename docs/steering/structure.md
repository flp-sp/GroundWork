# Steering — Estrutura

> Estrutura do repositório e convenções de organização. Perfil SDD: **Médio**.

## Estado atual do repositório

```text
.
├── AGENTS.md                 # instruções para agentes + decisões do projeto
├── LICENSE                   # GPL-3.0
└── docs/
    ├── GroundWork.zip        # wireframes originais (1.png, 2.png, 3.png)
    ├── prototipo.html        # protótipo clicável (referência de UI)
    ├── spec-knowledge.md     # base de conhecimento SDD
    ├── constitution.md       # princípios/limites
    ├── steering/
    │   ├── product.md
    │   ├── tech.md
    │   └── structure.md
    └── specs/
        └── 001-mvp/
            ├── requirements.md
            ├── design.md
            └── tasks.md
```

## Estrutura alvo (após scaffold Tauri v2)

O scaffold Tauri v2 (React + Vite + TS) deve adicionar, no mínimo:

```text
.
├── package.json
├── pnpm-lock.yaml
├── vite.config.ts
├── tsconfig*.json
├── index.html
├── src/                      # frontend (React)
│   ├── main.tsx
│   └── ...
├── src-tauri/                # backend Rust (Tauri)
│   ├── Cargo.toml
│   ├── tauri.conf.json
│   └── src/
│       └── ...
└── docs/                     # SDD + referências (já existente)
```

> Nota: a estrutura exata do template Tauri v2 pode variar levemente; o padrão do template deve ser respeitado.

## Convenções

- `docs/` concentra specs e referências do produto.
- `docs/specs/NNN-nome/` contém features/capacidades (perfil Médio: `requirements.md`, `design.md`, `tasks.md`).
- Não colocar código-fonte do app dentro de `docs/`.
- Não criar arquivos fora do que foi pedido/decidido.

## Mapeamento de configuração (decisão de produto)

- Configuração do **app** (global): provedores habilitados. (Formato/local no disco: pendente.)
- Configuração do **projeto**: agente principal, tipo de SDD, complexidade. (Formato/local no disco: pendente.)
