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
| 0021 | Autenticação: Argon2id, JWT de acesso, sessões e refresh em tabela | proposto |
| 0022 | Limite de requisições em tabela, com chave por HMAC e reserva atômica | proposto |
| 0023 | Token na web e proteção contra CSRF | proposto |
| 0024 | E-mail transacional e redefinição de senha | proposto |
| 0025 | Vínculos, cabeçalho `X-Barbearia`, leitura por conta e guardas | proposto |
| 0026 | Auditoria das operações administrativas | proposto |
| 0027 | Dinheiro em inteiro de centavos | proposto |
| 0028 | Convenção de listagem: paginação, busca, filtros e ordenação | proposto |
| 0029 | Associação conta–profissional e contratos entre módulos na mesma transação | proposto |
| 0030 | Horários recorrentes em minutos locais e disponibilidade configurada | proposto |
| 0031 | Clientes: ligação com a conta, consumidor do evento, reconciliação e máscara | proposto |
| 0032 | App mobile: navegação, armazenamento, testes e cliente em modo corpo | proposto |
| 0033 | Agendamentos: restrição de exclusão, ordem das travas, idempotência, tabela de eventos e 400 x 422 | proposto |
| 0034 | Horários disponíveis: grade de inícios, janela do cliente, "qualquer profissional" e leituras em lote | proposto |
| 0035 | Tempo real: SSE sobre `fetch`, filtro único, revogação por revalidação e instância única | proposto |
| 0036 | Edição de agendamento: privilégios, revalidação por mudança e porta de afetados | proposto |
| 0037 | Agendamento no app: `data` opcional, campo nos 422, chave de idempotência e rotas do fluxo | proposto |
