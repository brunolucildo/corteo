# ROADMAP — Corteo

> **Público:** agentes de código e pessoas que vão atuar no projeto.
> **Fonte de verdade:** este arquivo.
> **Status:** alvo (projeto novo: nada implementado)
> **Última revisão aprovada por:** Bruno Lucildo em 2026-12-22

> Registra apenas o que o responsável afirmou. Não há prazos: o projeto não tem data-alvo (R2).

## MVP

**MVP = Fases 1 a 3, com app básico** (R8, 2026-12-22).

## Fase 1 — Fundação

Estrutura da aplicação (monorepo, esqueleto das três apps), autenticação, perfis e permissões, cadastro de clientes, de profissionais e de serviços, configuração de horários.

## Fase 2 — Agendamentos

Agendamento mobile, agenda do barbeiro, agenda administrativa, gestão de atendimentos, cancelamentos e reagendamentos, notificações básicas.

## Fase 3 — Planos e financeiro

Cadastro de planos, contratação de assinaturas, controle de utilização, integração com pagamentos, controle de inadimplência, relatórios financeiros e **estimativa de comissão do barbeiro com fechamento mensal** (movida da Fase 5 em 2026-12-22).

## Fase 4 — Aplicativo e experiência (fora do MVP)

Finalização dos apps Android e iOS, notificações push, otimizações de experiência, testes de integração e homologação. **Publicação nas lojas: A DEFINIR**, por causa do orçamento só gratuito.

## Fase 5 — Evolução (fora do MVP)

Controle de caixa, gestão de despesas, estoque e produtos, programa de fidelidade, múltiplas unidades, painéis avançados. (Gestão de comissões saiu daqui.)

> Decidido (2026-12-22, Fase 5): unidade é um nível **dentro** da barbearia (um tenant, várias filiais); o administrador vê todas as unidades e os barbeiros ficam em uma só. Detalhes em `.plans/fase-5-evolucao-breakdown.md` e nas specs 0043 a 0054.

## Fora de escopo

Marketplace de barbearias, folha de pagamento, emissão de nota fiscal, pagamento presencial.

## Decisões e premissas

| Item | Estado | Origem | Impacto | Dono (se pendente) |
| --- | --- | --- | --- | --- |
| Fases 1 a 5 | decidido | contexto inicial §8 | ordem das specs | — |
| MVP = Fases 1 a 3 com app básico | decidido | R8, 2026-12-22 | escopo | — |
| Comissão na Fase 3 | decidido | R2, 2026-12-22 | escopo da Fase 3 | — |
| Publicação nas lojas | A DEFINIR | R2 | Fase 4 | Bruno Lucildo |
| "Unidades" versus "barbearias" | Decidido (2026-12-22): unidade é nível dentro da barbearia | Fase 5 | modelo de dados | Bruno Lucildo |
| Sem prazos | decidido | R2, 2026-12-22 | planejamento | — |
