# 0029 — Configuração de comissão

> Spec executável. Preencha todas as seções; `TODO` é lacuna, não requisito.
> Use `create-spec` para criar, `refine-spec` para auditar e `implement-me` para executar.

- **Status:** rascunho
- **Slug:** comissao-configuracao
- **Data:** 2026-12-22
- **Atualizado em:** 2026-12-22
- **Owner:** Bruno Lucildo
- **Relacionados:** `.plans/fase-3-planos-financeiro-breakdown.md`; depende de 0006 e 0007 (Fase 1); ADR 0013; `.docs/BUSINESS.md` §6.5

## 1. Escopo

### Dentro do escopo

- **Percentual de comissão por barbeiro** (profissional), definido pelo administrador na web.
- **Exceção por serviço**: percentual específico de um serviço para um barbeiro.
- Regra de **vigência**: a alteração vale para atendimentos concluídos a partir dela.
- Consulta da configuração pelo administrador e do **próprio percentual** pelo barbeiro.
- Auditoria das alterações.

### Fora do escopo

- Cálculo da estimativa, rateio da mensalidade e fechamento mensal → 0030.
- Evento de conclusão do atendimento → 0019.
- Pagamento efetivo ao barbeiro, folha e recibos → fora do produto (folha de pagamento está fora de escopo).
- Tabelas de comissão por faixa de produção e bônus → não pedidos.

## 2. Contexto

A regra decidida (ADR 0013): a comissão é **preço fixo do serviço × percentual do barbeiro**, com **exceção configurável por serviço**. Esta spec guarda só a **configuração**; o cálculo fica na 0030.

Quando o atendimento é concluído, o percentual vigente é **copiado** para o cálculo, de modo que mudar o percentual depois **não** reescreve o passado.

Decisões compartilhadas: percentuais com até duas casas decimais, guardados como inteiro em centésimos de ponto percentual (ex.: 40,50% é 4050); dinheiro em centavos; RLS; auditoria; dados pessoais fora de logs.

## 3. Necessidade de negócio

| Item | Descrição |
| --- | --- |
| Usuário/papel afetado | Administrador (configura) e barbeiro (consulta o próprio) |
| Decisão ou ação que muda | A barbearia define quanto cada barbeiro ganha sobre cada serviço |
| Resultado esperado | Configuração clara, com exceções, que alimenta a estimativa |
| Métrica de sucesso | O percentual da exceção prevalece sobre o do barbeiro no serviço correspondente |

## 4. Requisitos

| ID | Requisito | Prioridade | Critério de aceite |
| --- | --- | --- | --- |
| R1 | O administrador define o percentual base de cada barbeiro, de 0 a 100, com até duas casas decimais | Must | Given 40,5, When salva, Then guarda 4050; Given 120, Then recebe 422 |
| R2 | O administrador define uma exceção de percentual para um serviço de um barbeiro (mesma faixa e precisão do R1) | Must | Given barbeiro com 40% e exceção de 30% em "Barba", When consulta, Then o percentual efetivo de "Barba" é 30% |
| R3 | O percentual efetivo de um serviço é a exceção, se existir, senão o percentual base | Must | Given serviço sem exceção, When consulta, Then devolve o percentual base |
| R4 | O administrador remove uma exceção, voltando ao percentual base | Must | Given uma exceção, When remove, Then o efetivo volta ao base |
| R5 | Barbeiro sem percentual configurado fica "sem comissão definida" e a tela avisa o administrador | Must | Given barbeiro novo, When abre a configuração, Then vê o aviso |
| R6 | A alteração vale para atendimentos concluídos a partir dela; cada alteração (percentual base, criação, mudança ou remoção de exceção) guarda quem alterou e quando | Must | Given uma alteração, When consulta o histórico, Then mostra o valor anterior, o novo, o autor e o instante |
| R7 | O barbeiro consulta pela API apenas o próprio percentual efetivo por serviço (o app o mostra nas linhas da estimativa da 0030); o administrador consulta todos | Must | Given o barbeiro A, When consulta o B, Then recebe 403 |
| R8 | Somente administradores alteram; alterações geram auditoria sem dados pessoais; dados isolados por barbearia com RLS | Must | Given um barbeiro, When tenta alterar, Then recebe 403 |
| R9 | Tela de comissões na web com lista de barbeiros, percentual base, exceções e estados vazio, carregando e erro | Should | Given nenhum profissional, When abre, Then vê o estado vazio orientando o cadastro |

## 5. Fluxos e estados

- **Caminho feliz:** abrir comissões → escolher o barbeiro → definir o percentual base → adicionar uma exceção por serviço.
- **Vazio:** sem profissionais, estado vazio com link para o cadastro.
- **Carregando:** esqueleto da lista; botão bloqueado durante o envio.
- **Erro:** percentual fora da faixa (422), serviço inativo ou inexistente (422), sem permissão (403).
- **Sucesso parcial:** não se aplica.
- **Cancelamento/retry:** repetir o mesmo valor é idempotente e não gera histórico novo.

## 6. Acceptance Criteria

- [ ] Given um barbeiro com percentual base e uma exceção, When consulta o efetivo, Then a exceção prevalece no serviço dela.
- [ ] Given um percentual alterado, When consulta o histórico, Then há o registro com autor e instante.
- [ ] Given um barbeiro, When tenta alterar a configuração, Then é recusado.
- [ ] Given dois tenants, When cada um lista, Then não vê o outro.
- [ ] Given o E2E (Playwright, web e API), When roda, Then cobre definir, excepcionar, remover e permissões.

## 7. O que fazer

1. Modelar `comissao_barbeiro`, `comissao_excecao_servico` e o histórico, com `tenant_id`, RLS e migrations; criar a estrutura do módulo `financeiro` se a 0026 ainda não a criou.
2. Implementar o domínio (percentual efetivo) com TDD e os casos de uso.
3. Implementar endpoints (`/v1/comissoes`) com auditoria; criar a tela na web.
4. Escrever testes unitários, de integração e E2E; atualizar `API.md` e `DATA.md`.

## 8. O que não fazer

- Não calcular estimativa, rateio nem fechamento.
- Não reescrever atendimentos já concluídos.
- Não criar faixas, metas nem bônus.
- Não exibir o percentual de um barbeiro a outro.

## 9. Riscos e dependências

| Tipo | Descrição | Mitigação |
| --- | --- | --- |
| Dependência | 0006 (serviços) e 0007 (profissionais) | Executar na ordem do mapa |
| Risco | Percentual mal interpretado (4050 versus 40,50) | Tipo próprio no domínio e testes de conversão |
| Risco | Spec pequena | Mantida: tem papel, permissão e tela próprios e é pré-requisito da 0030 |

## 10. Resultado

- **Comando/verificação:** testes unitários, de integração e E2E Playwright (web e API).
- **Evidência esperada:** testes verdes cobrindo percentual efetivo, histórico e permissões.
- **Comportamento observável:** o administrador configura a comissão de cada barbeiro e o barbeiro vê o seu percentual.

## 11. Perguntas abertas e premissas

| Pergunta/Premissa | Impacto | Bloqueante? | Quem decide |
| --- | --- | --- | --- |
| Decidido (2026-12-22): percentual por barbeiro com exceção por serviço | modelo | — | Bruno Lucildo |
| Premissa: o percentual aceita até duas casas decimais | cálculo | Não | Bruno Lucildo |
| Premissa: não há percentual padrão da barbearia; sem configuração, não há comissão calculada | regra | Não | Bruno Lucildo |
| Premissa: percentual definido depois não recalcula atendimentos já concluídos sem percentual (consequência do R6; a 0030 os mantém como "sem comissão definida") | regra | Não | Bruno Lucildo |

## 12. Refinamento

| Data | O que mudou | Motivo |
| --- | --- | --- |
| 2026-12-22 | Criada em rascunho | `breakdown-specs` da Fase 3 |
| 2026-12-22 | R2: faixa da exceção; R6: histórico cobre exceções; R7: escopo da consulta do barbeiro (API; tela na 0030); premissa sobre atendimentos sem percentual | Faixa da exceção omitida, histórico ambíguo e consequência de R6 não registrada |
