//! Initial SDD structure templates (Portuguese-BR).

pub fn files_for(complexity: &str) -> Vec<(&'static str, &'static str)> {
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
                "# Projeto\n\n> Contexto geral do projeto.\n",
            ));
            files.push((
                ".groundwork/constitution.md",
                "# Constituição\n\n> Princípios inegociáveis do projeto.\n",
            ));
            for (name, body) in [
                ("product", "# Produto\n\n## Visão\n\n"),
                ("tech", "# Tecnologia\n\n## Stack\n\n"),
                ("structure", "# Estrutura\n\n"),
            ] {
                files.push((
                    match name {
                        "product" => ".groundwork/steering/product.md",
                        "tech" => ".groundwork/steering/tech.md",
                        _ => ".groundwork/steering/structure.md",
                    },
                    body,
                ));
            }
            files.push((
                ".groundwork/planning/prd.md",
                "# PRD\n\n## Contexto\n\n## Requisitos de alto nível\n",
            ));
            files.push((
                ".groundwork/planning/architecture.md",
                "# Arquitetura\n\n## Visão geral\n\n## Decisões estruturais\n",
            ));
            files.push((
                ".groundwork/planning/epics.md",
                "# Épicos\n\n## Épico 1\n",
            ));
            files.push((".groundwork/planning/decisions/.gitkeep", ""));
            files.push((".groundwork/specs/.gitkeep", ""));
            files.push((".groundwork/changes/.gitkeep", ""));
            files.push((".groundwork/archive/.gitkeep", ""));
        }
        _ => {}
    }

    files
}
