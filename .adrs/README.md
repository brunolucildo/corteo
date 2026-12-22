# ADRs — decisões de arquitetura

Cada decisão estrutural do Corteo é registrada aqui, em um arquivo próprio.

## Padrão de nome

`NNNN-titulo-em-kebab-case.md`, numeração sequencial. O próximo número livre é o seguinte ao maior existente.

## Status

`proposto`, `aceito`, `aceito (retroativo)` ou `substituído por NNNN`. Um ADR só passa a `aceito` com a decisão explícita do responsável.

## Modelo

O modelo está em `.docs/RULES.md`, seção 5. Crie ADR quando a decisão mudar estrutura de pastas, adicionar dependência relevante, definir contrato entre partes, escolher tecnologia, alterar modelo de dados, autenticação, multi-tenancy ou estratégia de testes e observabilidade.

## Índice

| ADR | Título | Status |
| --- | --- | --- |
| 0001 a 0015 | ver os arquivos (decisões estruturais iniciais) | aceito |
| 0016 | Toolchain do esqueleto (testes, lint, tipos, contrato, dependências, logger) | proposto |
| 0017 | Formato de erro `problem+json`, correlação e log sem query string | proposto |
| 0018 | Organização do monorepo | proposto |
| 0019 | Migrations e contêiner próprio de teste | proposto |
| 0020 | Propagação do tenant, papéis de banco e executor transacional | proposto |
