//! Initial SDD structure templates (Portuguese-BR).

pub fn files_for(complexity: &str) -> Result<Vec<(&'static str, &'static str)>, String> {
    let mut files = Vec::new();

    match complexity {
        "Simples" => {
            files.push((
                ".groundwork/project.md",
                "# Projeto\n\n> Contexto e regras em um único arquivo.\n\n## Visão\n\nDescreva o projeto em poucas linhas.\n\n## Regras\n\n- Regra inicial 1\n- Regra inicial 2\n",
            ));
            files.push((
                ".groundwork/specs/001-feature/spec.md",
                "# 001 — Nome da feature\n\n## O quê\n\nDescreva o comportamento esperado.\n\n## Critérios de aceite\n\n- [ ] Critério 1\n- [ ] Critério 2\n\n## Notas de design\n\nNotas curtas de implementação (sem arquivo separado neste perfil).\n",
            ));
            files.push((
                ".groundwork/specs/001-feature/tasks.md",
                "# Tarefas — 001\n\n- [ ] Tarefa 1\n- [ ] Tarefa 2\n",
            ));
        }
        "Médio" => {
            files.push((
                ".groundwork/constitution.md",
                "# Constituição\n\n> Princípios inegociáveis do projeto.\n\n- A spec é o artefato principal\n- Regra inicial 2\n",
            ));
            files.push((
                ".groundwork/steering/product.md",
                "# Produto\n\n## Visão\n\nDescreva o produto e o público.\n\n## Objetivos\n\n- Objetivo 1\n",
            ));
            files.push((
                ".groundwork/steering/tech.md",
                "# Tecnologia\n\n## Stack\n\n- Linguagem / framework\n\n## Padrões\n\n- Padrão inicial\n",
            ));
            files.push((
                ".groundwork/steering/structure.md",
                "# Estrutura\n\nDescreva a organização do código e dos documentos.\n",
            ));
            files.push((
                ".groundwork/specs/001-feature/requirements.md",
                "# Requisitos — 001\n\n## Histórias\n\n- Como usuário, quero...\n\n## Critérios de aceite\n\n- [ ] Critério 1\n",
            ));
            files.push((
                ".groundwork/specs/001-feature/design.md",
                "# Design — 001\n\n## Abordagem\n\nDescreva a solução.\n\n## Componentes\n\n- Componente 1\n",
            ));
            files.push((
                ".groundwork/specs/001-feature/tasks.md",
                "# Tarefas — 001\n\n- [ ] Tarefa 1\n- [ ] Tarefa 2\n",
            ));
        }
        "Complexo" => {
            files.push((
                ".groundwork/project.md",
                "# Projeto\n\n> Contexto geral do projeto.\n\n## Visão\n\nDescreva o produto e o público.\n",
            ));
            files.push((
                ".groundwork/constitution.md",
                "# Constituição\n\n> Princípios inegociáveis do projeto.\n\n- A spec é o artefato principal\n- Regra inicial 2\n",
            ));
            files.push((
                ".groundwork/steering/product.md",
                "# Produto\n\n## Visão\n\nDescreva o produto e o público.\n\n## Objetivos\n\n- Objetivo 1\n",
            ));
            files.push((
                ".groundwork/steering/tech.md",
                "# Tecnologia\n\n## Stack\n\n- Linguagem / framework\n\n## Padrões\n\n- Padrão inicial\n",
            ));
            files.push((
                ".groundwork/steering/structure.md",
                "# Estrutura\n\nDescreva a organização do código e dos documentos.\n",
            ));
            files.push((
                ".groundwork/planning/prd.md",
                "# PRD\n\n## Contexto\n\n## Problema\n\n## Requisitos de alto nível\n\n- Requisito 1\n",
            ));
            files.push((
                ".groundwork/planning/architecture.md",
                "# Arquitetura\n\n## Visão geral\n\n## Componentes\n\n## Decisões estruturais\n",
            ));
            files.push((
                ".groundwork/planning/epics.md",
                "# Épicos\n\n## Épico 1\n\n- Objetivo:\n- Critério de sucesso:\n",
            ));
            files.push((
                ".groundwork/planning/decisions/001-decisao-inicial.md",
                "# ADR 001 — Decisão inicial\n\n## Status\n\nAceita\n\n## Contexto\n\nDescreva o contexto da decisão.\n\n## Decisão\n\nDescreva a decisão tomada.\n\n## Consequências\n\n- Consequência 1\n",
            ));
            files.push((
                ".groundwork/specs/001-feature/spec.md",
                "# 001 — Nome da capacidade\n\n## Visão geral\n\nDescreva a capacidade e seu objetivo.\n\n## Requisitos\n\n- [ ] Requisito 1\n\n## Cenários\n\n### Cenário 1\n- Dado ...\n- Quando ...\n- Então ...\n",
            ));
            files.push((
                ".groundwork/changes/001-mudanca/proposal.md",
                "# Proposta — 001 Mudança\n\n## Por quê\n\nExplique o motivo da mudança.\n\n## O que muda\n\n- Mudança 1\n\n## Impacto\n\n- Specs afetadas:\n- Código afetado:\n",
            ));
            files.push((
                ".groundwork/changes/001-mudanca/design.md",
                "# Design — 001 Mudança\n\n## Abordagem\n\nDescreva a solução proposta.\n\n## Detalhes\n\n- Detalhe 1\n",
            ));
            files.push((
                ".groundwork/changes/001-mudanca/tasks.md",
                "# Tarefas — 001 Mudança\n\n- [ ] 1.1 Tarefa 1\n- [ ] 1.2 Tarefa 2\n",
            ));
            files.push((
                ".groundwork/changes/001-mudanca/specs/001-feature/spec.md",
                "# Delta — 001-feature\n\n## ADDED Requirements\n\n### Requisito novo\nDescreva o requisito.\n\n#### Scenario: Exemplo\n- Dado ...\n- Quando ...\n- Então ...\n",
            ));
            files.push((".groundwork/archive/.gitkeep", ""));
        }
        _ => return Err(format!("complexidade de SDD inválida: {}", complexity)),
    }

    Ok(files)
}
