# TESTING — Corteo

> **Público:** agentes de código e pessoas que vão atuar no projeto.
> **Fonte de verdade:** este arquivo (alvo); depois, os testes do repositório.
> **Status:** alvo (projeto novo: nada implementado)
> **Última revisão aprovada por:** Bruno Lucildo em 2026-12-22

## 1. Princípio

Quanto mais alto o teste, mais componentes reais. Banco, RLS e restrição de exclusão **não** são simulados nos testes de integração.

## 2. Pirâmide aprovada (R5A, 2026-12-22)

| Nível | O que prova | Ambiente |
| --- | --- | --- |
| Unitário (camada `domain`) | regras de agenda, comissão e assinatura | sem banco nem rede |
| Integração da API | casos de uso, RLS, restrição de exclusão, idempotência | **PostgreSQL real em contêiner** |
| E2E (poucos, fluxos críticos) | fluxos completos de web e API | **Playwright** (regra fixa do fluxo) |
| Componente (mobile) | telas do app | por ora, **único** teste automatizado do mobile |

- **TDD** nas regras de domínio (cálculos e disponibilidade); nos demais, testes depois do código.
- **Meta de cobertura:** numérica, só em `domain` e `application`. Valor **A DEFINIR**.
- **O que não testar:** nada específico (nenhuma exclusão registrada).

## 3. E2E

- **Playwright** para a web e para a API HTTP.
- **Exceção registrada pelo responsável:** o app mobile nativo não é coberto pelo Playwright; por ora é testado apenas com testes de componente, e o E2E mobile será decidido na Fase 4.

## 4. Como o ambiente de teste é montado

- Fakes versus reais: banco **real**. Gateway (Mercado Pago), e-mail (Resend), Supabase Storage e Expo Push: **A DEFINIR** (fake, sandbox ou dublê).
- Relógio e fuso: regras de agenda dependem de data e hora; o relógio deve ser injetável nos testes (a definir na spec do esqueleto).
- Dados: nunca dados reais de pessoas (`RULES.md`).

> ⚠ A DEFINIR: executor de testes (unitário, integração e componente) — impacto: scripts e CI — dono: Bruno Lucildo
> ⚠ A DEFINIR: como subir o contêiner do banco nos testes e como rodar as migrations — impacto: tempo e confiabilidade da suíte — dono: Bruno Lucildo

## 5. Testes que o projeto exige por decisão

Aprovados pelo responsável em 2026-12-22 (G4 do bloco 2):

- **Isolamento entre tenants:** provar que uma barbearia não lê nem escreve dados de outra (ADR 0004).
- **Conflito de agenda:** provar que dois agendamentos simultâneos no mesmo horário não coexistem (ADR 0009).
- **Idempotência de pagamento:** o mesmo evento do gateway não é processado duas vezes (`BUSINESS.md` 6.4).

Esses testes são obrigatórios na suíte, mas **não** são gate de merge (`QA.md` seção 3).

## 6. Testes de contrato

> ⚠ A DEFINIR: como verificar que o cliente gerado e o OpenAPI continuam coerentes com a API — impacto: web e mobile — dono: Bruno Lucildo

## 7. Como escrever um teste novo

*Origem: modelo — aprovado no G4.*

1. Escolha o nível mais baixo que prova o comportamento.
2. Escreva o teste antes quando for regra de domínio.
3. Use dados fictícios.
4. Rode o teste sozinho e depois a suíte do gate.

## Decisões e premissas

| Item | Estado | Origem | Impacto | Dono (se pendente) |
| --- | --- | --- | --- | --- |
| Pirâmide, TDD no domínio, Postgres real | decidido | R5A, 2026-12-22 | testes | — |
| E2E sempre com Playwright; mobile só componente por ora | decidido | R7C, 2026-12-22 | testes | — |
| Cobertura numérica em `domain` e `application` | decidido (valor A DEFINIR) | R5A | gate | Bruno Lucildo |
| Sem exclusões de teste | decidido | R5A | cobertura | — |
| Testes obrigatórios de isolamento, de agenda e de idempotência | decidido | G4 do bloco 2, 2026-12-22 | qualidade | — |
| Executor de testes e dublês de integrações | A DEFINIR | R5A | scripts | Bruno Lucildo |
