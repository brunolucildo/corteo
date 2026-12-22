# INFRASTRUCTURE — Corteo

> **Público:** agentes de código e pessoas que vão atuar no projeto.
> **Fonte de verdade:** este arquivo (alvo); depois, a configuração de infraestrutura no repositório.
> **Status:** alvo (projeto novo: nada implementado)
> **Última revisão aprovada por:** Bruno Lucildo em 2026-12-22

## 1. Restrições

- **Somente planos gratuitos** (R2, 2026-12-22). Limites e condições mudam: **a conferir** em cada provedor.
- Projeto de portfolio, sem uso profissional, sem prazo, desenvolvido por uma pessoa.

## 2. Ambientes (aprovado em R5B)

| Ambiente | Descrição | Como sobe |
| --- | --- | --- |
| Local | desenvolvimento, com Docker Compose (sugestão aprovada, R3b) | A DEFINIR |
| Demonstração | **um** ambiente publicado, para mostrar o portfolio | A DEFINIR |

Não há staging separado.

## 3. Hospedagem

> ⚠ A DEFINIR: hospedagem de web, API e PostgreSQL (adiada para a spec de infraestrutura) — impacto: custo, backup e viabilidade do SSE — dono: Bruno Lucildo

## 4. CI/CD

- O repositório está no **GitHub**, acesso por HTTPS: `https://github.com/brunolucildo/corteo.git`, branch `main` (confirmado em 2026-12-22).
- Os gates de merge (lint, tipos, build e E2E) devem rodar em CI (`QA.md`).

> **Decidido (2026-12-22):** ferramenta de CI é o GitHub Actions (ver `QA.md`).
> ⚠ A DEFINIR: desenho do pipeline e quando cada gate roda — impacto: merge — dono: Bruno Lucildo (definir na spec 0001)
> ⚠ A DEFINIR: estratégia de release e rollback do ambiente de demonstração — impacto: operação — dono: Bruno Lucildo

## 5. Variáveis de ambiente e segredos

> ⚠ A DEFINIR: lista de variáveis (nomes e propósito, sem valores) e onde ficam os segredos por ambiente — impacto: segurança e onboarding — dono: Bruno Lucildo

## 6. Serviços externos

Mercado Pago, Resend, Supabase Storage e Expo: ver `INTEGRATIONS.md`.

## 7. Backup e continuidade

O contexto §7 exige rotinas de backup.

> ⚠ A DEFINIR: backup e restauração do PostgreSQL (dependem da hospedagem) — impacto: continuidade e LGPD — dono: Bruno Lucildo

## 8. Distribuição do app mobile

> ⚠ A DEFINIR: como o app é distribuído (lojas, build interno ou Expo); a publicação nas lojas pode envolver contas pagas, a conferir — impacto: Fase 4 — dono: Bruno Lucildo

## 9. Custos conhecidos

Nenhum custo previsto (só planos gratuitos). Contas de desenvolvedor das lojas, se a publicação for escolhida, ficariam fora desse orçamento.

## Decisões e premissas

| Item | Estado | Origem | Impacto | Dono (se pendente) |
| --- | --- | --- | --- | --- |
| Somente planos gratuitos | decidido | R2, 2026-12-22 | todas as escolhas | — |
| Ambientes: local mais um de demonstração | sugestão aprovada | R5B, 2026-12-22 | operação | — |
| Docker Compose no local | sugestão aprovada | R3b, 2026-12-22 | ambiente | — |
| GitHub, HTTPS, repositório `brunolucildo/corteo` | decidido | R7A1 e G5, 2026-12-22 | CI | — |
| Hospedagem | A DEFINIR (adiada) | R3b | custo e SSE | Bruno Lucildo |
| CI, release, rollback | A DEFINIR | R7A1 | merge | Bruno Lucildo |
| Variáveis e segredos | A DEFINIR | R5B | segurança | Bruno Lucildo |
| Backup | A DEFINIR | contexto §7 | continuidade | Bruno Lucildo |
| Distribuição do app | A DEFINIR | R2 | Fase 4 | Bruno Lucildo |
