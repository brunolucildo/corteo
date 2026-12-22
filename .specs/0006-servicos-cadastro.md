# 0006 — Cadastro de serviços e categorias

> Spec executável. Preencha todas as seções; `TODO` é lacuna, não requisito.
> Use `create-spec` para criar, `refine-spec` para auditar e `implement-me` para executar.

- **Status:** rascunho
- **Slug:** servicos-cadastro
- **Data:** 2026-12-22
- **Atualizado em:** 2026-12-22
- **Owner:** Bruno Lucildo
- **Relacionados:** `.plans/fase-1-fundacao-breakdown.md`; depende de 0005; ADR 0004; `.docs/BUSINESS.md` §3 e §6.2, `DATA.md` §5

## 1. Escopo

### Dentro do escopo

- Cadastro, edição, ativação e desativação de **serviços**: nome, descrição, categoria, preço, duração estimada e tempo adicional entre atendimentos.
- Cadastro, edição, ativação e desativação de **categorias** de serviço.
- Consulta dos serviços ativos por qualquer vínculo da barbearia (base para o agendamento na Fase 2).
- Telas web do administrador: listagem com busca e filtros, formulário e estados.

### Fora do escopo

- Associação de profissionais aos serviços → 0007 (lado do profissional).
- Exceção de percentual de comissão por serviço → Fase 3.
- Serviços incluídos em planos → Fase 3.
- Congelamento de preço e duração no agendamento → Fase 2 (esta spec garante que o serviço guarda os valores vigentes).
- Fotos de serviços (upload) → backlog.

## 2. Contexto

O serviço é um item vendável com **preço fixo no cadastro** (`BUSINESS.md` §3); serviço avulso não é pago pelo app, mas o preço alimenta a estimativa de comissão (Fase 3). A duração e o tempo adicional definem o tempo ocupado na agenda (Fase 2). Esta é a primeira spec de negócio: usa a guarda de autorização (0005) e a RLS (0002) e deve dar o exemplo de como um módulo é estruturado (`servicos`, camadas `domain`, `application`, `infrastructure`, `presentation`).

Decisões compartilhadas: toda tabela com `tenant_id` e RLS; só o administrador altera; dinheiro em BRL.

## 3. Necessidade de negócio

| Item | Descrição |
| --- | --- |
| Usuário/papel afetado | Administrador (gerencia); demais papéis apenas consultam serviços ativos |
| Decisão ou ação que muda | A barbearia passa a ter um catálogo próprio de serviços e categorias |
| Resultado esperado | Catálogo pronto para agendamento, plano e comissão |
| Métrica de sucesso | O administrador cria, edita e desativa serviços; a consulta ativa reflete o catálogo |

## 4. Requisitos

| ID | Requisito | Prioridade | Critério de aceite |
| --- | --- | --- | --- |
| R1 | O administrador cria e edita serviços com nome, descrição, categoria, preço em centavos de real, duração em minutos e tempo adicional em minutos | Must | Given dados válidos, When salva, Then o serviço aparece na listagem; Given preço negativo ou duração menor ou igual a zero, Then é recusado |
| R2 | O nome do serviço é único por barbearia entre os serviços ativos | Must | Given um nome já usado entre ativos, When salva, Then é recusado |
| R3 | O administrador cria, edita, ativa e desativa categorias; um serviço pertence a uma categoria | Must | Given uma categoria com serviços ativos, When tenta desativá-la, Then a desativação é recusada com mensagem indicando que há serviços ativos (decidido) |
| R4 | Serviços e categorias não são excluídos; apenas desativados, preservando o histórico | Must | Given um serviço, When desativa, Then deixa de aparecer na consulta de ativos e continua legível por identificador |
| R5 | A listagem tem busca por nome e filtros por categoria e estado, com paginação por página e tamanho (padrão 20, máximo 100), convenção que esta spec documenta em `API.md` | Must | Given 30 serviços, When filtra por categoria e busca, Then recebe o recorte paginado |
| R6 | Qualquer vínculo ativo consulta os serviços ativos; só o administrador altera | Must | Given um cliente, When chama a consulta, Then recebe os ativos; When tenta criar, Then 403 |
| R7 | Os dados de cada barbearia são isolados por `tenant_id` e RLS | Must | Given serviços em A e B, When A lista, Then não vê os de B (teste de isolamento do módulo) |
| R8 | Telas web de listagem, criação e edição, com estados vazio, carregando e erro | Should | Given nenhuma categoria, When abre o cadastro de serviço, Then é orientado a criar uma categoria |
| R9 | A consulta de um serviço devolve preço, duração e tempo adicional vigentes e a data da última alteração, para a Fase 2 copiá-los ao agendamento | Must | Given um serviço com preço alterado, When consulta por identificador, Then recebe o preço atual e a data da alteração |

## 5. Fluxos e estados

- **Caminho feliz:** criar categoria → criar serviço → listar → editar → desativar.
- **Vazio:** "Nenhum serviço cadastrado" com ação de criar; "Crie uma categoria primeiro" quando não há categorias.
- **Carregando:** esqueleto de lista e botões bloqueados no envio.
- **Erro:** validação por campo; nome duplicado; falha de rede com opção de repetir.
- **Sucesso parcial:** não se aplica.
- **Cancelamento/retry:** formulário descarta alterações ao cancelar, com aviso se houver mudanças não salvas.

## 6. Acceptance Criteria

- [ ] Given o administrador, When cadastra "Corte" com categoria, preço e duração, Then o serviço é listado e consultável pelos clientes.
- [ ] Given um serviço desativado, When um cliente consulta, Then ele não aparece.
- [ ] Given duas barbearias, When cada uma lista, Then cada uma vê só os seus (teste de isolamento).
- [ ] Given um cliente, When tenta criar um serviço, Then recebe 403.
- [ ] Given o E2E (Playwright), When roda, Then cobre criar, editar, desativar e filtrar.

## 7. O que fazer

1. Modelar `servico` e `categoria` com `tenant_id`, RLS e migrations.
2. Implementar o domínio (validações de preço, duração e nome) com TDD.
3. Implementar casos de uso, endpoints (`/v1/servicos`, `/v1/categorias-servico`) e permissões.
4. Criar as telas web e o consumo pelo cliente gerado.
5. Definir e documentar em `API.md` a convenção de paginação, filtros e ordenação (hoje A DEFINIR), reutilizada pelas 0007 e 0009.
6. Escrever testes de integração (incluindo isolamento) e E2E.

## 8. O que não fazer

- Não excluir fisicamente serviços ou categorias.
- Não implementar comissão, planos nem agenda.
- Não usar ponto flutuante para dinheiro: o valor é inteiro em centavos.
- Não aceitar escrita de papéis que não sejam administrador.

## 9. Riscos e dependências

| Tipo | Descrição | Mitigação |
| --- | --- | --- |
| Dependência | 0005 (guarda, cabeçalho de barbearia, papéis) | Executar depois da 0005 |
| Risco | Decisão de dinheiro tomada aqui vale para todo o financeiro | Decidido em 2026-12-22 (inteiro em centavos); registrar em ADR |
| Risco | Estrutura do módulo vira referência para os demais | Seguir `ARCHITECTURE.md` §5.3 à risca |

## 10. Resultado

- **Comando/verificação:** testes unitários, de integração (com isolamento) e E2E Playwright.
- **Evidência esperada:** testes verdes; consulta de ativos respeitando papel e barbearia.
- **Comportamento observável:** o administrador mantém o catálogo na web; o cliente consulta os serviços ativos pela API.

## 11. Perguntas abertas e premissas

| Pergunta/Premissa | Impacto | Bloqueante? | Quem decide |
| --- | --- | --- | --- |
| Decidido (2026-12-22): dinheiro em inteiro de centavos, BRL; o arredondamento da comissão e do rateio é decidido na spec da Fase 3 | preço, cobrança e comissão em todo o sistema | — | Bruno Lucildo |
| Decidido (2026-12-22): duração e tempo adicional em minutos inteiros | agenda | — | Bruno Lucildo |
| Granularidade mínima do horário (ex.: múltiplos de 5 ou 15 minutos) | agenda (Fase 2) | Não | Bruno Lucildo |
| Decidido (2026-12-22): nome único apenas entre serviços ativos | cadastro | — | Bruno Lucildo |
| Decidido (2026-12-22): serviço exige categoria | cadastro | — | Bruno Lucildo |
| Decidido (2026-12-22): desativar categoria com serviços ativos é recusado | cadastro | — | Bruno Lucildo |
| Decidido (2026-12-22): paginação por página e tamanho (padrão 20, máximo 100); filtros e ordenação são definidos nesta spec | listagens das 0006, 0007 e 0009 | — | Bruno Lucildo |

## 12. Refinamento

| Data | O que mudou | Motivo |
| --- | --- | --- |
| 2026-12-22 | Criada em rascunho | `breakdown-specs` da Fase 1 |
| 2026-12-22 | R3 e R9 reescritos para serem verificáveis (**antes:** R9 pedia o valor anterior "não perdido de forma que impeça a cópia"; **depois:** consulta devolve valores vigentes e data da alteração; confirmar); convenção de paginação atribuída a esta spec | Auditoria do `refine-spec` |
| 2026-12-22 | Decisões do responsável aplicadas (quiz de 2026-12-22); perguntas respondidas marcadas como decididas | Quiz de decisões da Fase 1 |
