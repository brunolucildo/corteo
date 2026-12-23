# BUSINESS — Corteo

> **Público:** agentes de código e pessoas que vão atuar no projeto.
> **Fonte de verdade:** este arquivo.
> **Status:** alvo (projeto novo: nada implementado)
> **Última revisão aprovada por:** Bruno Lucildo em 2026-12-22

## 1. Problema e proposta de valor

- **Problema (declarado pelo responsável, 2026-12-22):** a barbearia que o responsável frequenta usa um site amador apenas para o agendamento. Não há gestão integrada de profissionais, serviços, planos e financeiro.
- **Proposta:** uma plataforma única para gerenciar uma barbearia: agendamento online, profissionais, serviços, planos de assinatura, financeiro e estimativa de comissão.
- **Tipo e estágio:** **projeto de portfolio**. Não há uso profissional nem usuários reais por enquanto. Sem prazo. Desenvolvido por uma pessoa, usando apenas planos gratuitos.
- **Origem:** a barbearia citada é a inspiração do domínio; ainda não é cliente piloto.

> ⚠ A DEFINIR: critério de sucesso concreto e observável do portfolio (ex.: demo publicada e fluxo completo funcionando) — impacto: critérios de aceite do MVP — dono: Bruno Lucildo

## 2. Usuários e papéis

| Papel | O que faz | Canal prioritário |
| --- | --- | --- |
| Cliente | Agenda serviços, contrata plano, acompanha atendimentos e pagamentos | App mobile (web possível) |
| Barbeiro | Acompanha a agenda, consulta atendimentos, atualiza o status, vê a estimativa de comissão | App mobile |
| Administrador | Gere profissionais, clientes, serviços, planos, agenda, financeiro e comissões | Web (mobile possível) |

- O papel vive no **vínculo do usuário com cada barbearia** (ADR 0005): a mesma conta pode ser cliente em uma barbearia e outra coisa em outra.
- **Multi-tenant desde o início:** cada barbearia é um tenant isolado (ADR 0004). Uma barbearia é criada manualmente pelo responsável; o cliente entra por **código ou link da barbearia** no app único. Não há cadastro self-service de barbearias.

## 3. Glossário do domínio

| Termo | Significado |
| --- | --- |
| Barbearia (tenant) | Unidade de isolamento de dados do SaaS |
| Vínculo | Relação entre uma conta e uma barbearia, com um papel |
| Serviço | Item vendável com nome, descrição, categoria, **preço fixo no cadastro**, duração estimada e tempo adicional entre atendimentos |
| Agendamento | Reserva de horário de um ou mais serviços com um profissional |
| Status do agendamento | Agendado, Confirmado, Em atendimento, Concluído, Cancelado, Cliente ausente |
| Plano | Modalidade mensal com valor, serviços incluídos, quantidade de utilizações, benefícios e regras |
| Assinatura | Contrato de um cliente com um plano; **uma ativa por vez** por cliente na mesma barbearia |
| Utilização | Consumo de um benefício do plano por um atendimento |
| Cobrança / pagamento | Valor de assinatura a receber e seu registro (automático pelo gateway ou manual) |
| Inadimplência | Cobrança vencida além da tolerância configurada |
| Jornada, intervalo, folga, férias, ausência, bloqueio | Regras de disponibilidade do profissional |
| Comissão | Parte do valor de um atendimento que cabe ao barbeiro (ver seção 6.5) |
| Estimativa de comissão | Valor acumulado no mês para o barbeiro, calculado ao concluir atendimentos |
| Fechamento mensal | Marcação do mês de comissão como "pago" |
| MRR | Receita recorrente mensal das assinaturas ativas |

> ⚠ A DEFINIR: distinção formal entre "agendamento" e "atendimento" (o texto original usa os dois; aqui "atendimento" é tratado como o agendamento em execução ou realizado) — impacto: nomes de entidades e telas — dono: Bruno Lucildo

## 4. Fluxo de valor

1. O administrador cadastra serviços, profissionais (jornada, intervalos, serviços executados), planos e percentuais de comissão.
2. O cliente entra na barbearia por código ou link, escolhe serviços e profissional (ou qualquer um disponível), vê horários e confirma.
3. O barbeiro vê a agenda e atualiza o status do atendimento; ao **Concluir**, o valor entra na estimativa de comissão.
4. O cliente pode assinar um plano (cobrança pelo gateway); utilizações são consumidas nos atendimentos.
5. O administrador acompanha dashboard, inadimplência, receita e comissões, e marca o mês como "pago" no fechamento.

## 5. Escopo

| Prioridade | O que entra | Origem |
| --- | --- | --- |
| **Must (MVP)** | Fases 1 a 3 do `ROADMAP.md` com **app básico**: fundação, agendamentos, planos e financeiro (inclui estimativa de comissão) | decidido 2026-12-22 |
| Should/Could | Fase 4: finalização dos apps, push completo, otimizações, testes de homologação; distribuição do app (A DEFINIR) | decidido 2026-12-22 |
| Won't (por ora) | Fase 5: caixa, despesas, estoque e produtos, programa de fidelidade, múltiplas unidades (nível dentro da barbearia, decidido em 2026-12-22), painéis avançados; specs 0043 a 0054 | contexto inicial; "gestão de comissões" saiu da Fase 5 |
| **Fora de escopo** | Marketplace de barbearias; folha de pagamento; emissão de nota fiscal; pagamento presencial (o app não processa) | decidido 2026-12-22 |

> ⚠ A DEFINIR: o que exatamente é "app básico" no MVP (quais telas e se inclui push) — impacto: escopo das specs de mobile nas Fases 2 e 3 — dono: Bruno Lucildo

## 6. Regras de produto que o código deve respeitar

### 6.1 Agendamentos

- O cliente agenda com no mínimo **1 hora** e no máximo **7 dias** de antecedência, no fuso da barbearia; o administrador não tem essa janela, e ninguém agenda no passado (spec 0012).
- A duração considerada é a **soma** dos serviços selecionados (mais o tempo adicional entre atendimentos, quando configurado).
- Não é permitido agendar em horário ocupado; o sistema respeita jornada, folgas, férias, intervalos e bloqueios.
- O cliente escolhe um profissional ou "qualquer profissional disponível".
- O administrador pode criar, editar, cancelar, reagendar e trocar o profissional.
- Alterações atualizam a disponibilidade em tempo real (SSE, ADR 0012).
- Proteção contra agendamentos simultâneos conflitantes garantida pelo banco (ADR 0009).
- O cliente **solicita** reagendamento; o cancelamento é direto.

> **Decidido (2026-12-22, Fase 2):** o cliente cancela até **2 horas antes** do horário (o administrador cancela a qualquer momento antes do atendimento); a solicitação de reagendamento é **aprovada ou recusada pelo administrador**. Um agendamento **nasce Agendado**, o barbeiro ou o administrador o confirma, e "qualquer profissional" escolhe quem tem **menos atendimentos no dia** (empate pela ordem de cadastro). O intervalo dos horários de início é **configurado por serviço**.

### 6.2 Serviços e profissionais

- Cada profissional executa um ou mais serviços; um serviço pode ser executado por vários profissionais.
- O agendamento guarda o **preço e a duração do momento da criação**. Alterar um serviço **não** altera agendamentos existentes.

### 6.3 Planos e assinaturas

- Um cliente tem **no máximo uma assinatura ativa por vez** na mesma barbearia; trocar de plano é uma alteração.
- Planos podem ter limites de utilização por serviço e limite de agendamentos.
- Créditos podem **expirar ou acumular**, conforme configuração do plano.
- Todo consumo de benefício é registrado.
- Cancelar uma assinatura **não apaga** o histórico.

> **Decidido (2026-12-22, Fase 3):** o período de cobrança é **mensal**, com vencimento no mesmo dia da contratação; a **troca de plano vale no próximo ciclo** e os créditos não usados do plano anterior **não migram**; o cliente **cancela direto** (vale no fim do ciclo pago) e a **alteração é solicitada** e decidida pelo administrador; benefícios e descontos são **texto informativo**; o cliente escolhe **"usar plano"** ao agendar (crédito reservado, devolvido se cancelar; Cliente ausente consome); a **suspensão por atraso bloqueia só os créditos**, e o agendamento avulso continua.

### 6.4 Pagamentos e inadimplência

- **Só assinaturas são cobradas pelo app.** Serviço avulso **não** é pago pelo app.
- Pagamento pode ser confirmado automaticamente por notificação do gateway ou **registrado manualmente** pelo administrador.
- O sistema mantém histórico financeiro, controla pendentes e vencidos e **impede processar o mesmo pagamento duas vezes**.
- O administrador configura a **tolerância**; pode haver suspensão automática de benefícios após determinado período; o cliente é notificado; a regularização atualiza o status da assinatura.

- O "registro de pagamentos manuais" do financeiro refere-se a **mensalidades** de assinatura. "Não há pagamento presencial" significa que o app **não processa** pagamento de serviço avulso (confirmado em 2026-12-22).

### 6.5 Comissão do barbeiro (entra com a Fase 3)

- Quando um atendimento vai para **Concluído**, entra na estimativa do barbeiro: **preço fixo do serviço × percentual do barbeiro**. O percentual é **por barbeiro**, com **exceção configurável por serviço**.
- A estimativa não depende de o pagamento do serviço avulso ter sido feito, porque o sistema não o conhece.
- Para atendimentos feitos **por plano**, a mensalidade é **rateada entre os barbeiros pelo número de atendimentos concluídos no mês**, e cada barbeiro recebe o seu percentual sobre a sua parte.
- Administrador e barbeiro veem a estimativa do mês. Ao virar o mês, o administrador pode marcá-lo como **"pago"** (fechamento mensal).

> **Decidido (2026-12-22, Fase 3):** o rateio usa as **mensalidades confirmadas no mês**; sem atendimento por plano no mês, **não há nada a ratear**; o arredondamento é **half-up em cada parte** (a soma pode diferir em centavos); atendimento concluído **após o fechamento** entra como **ajuste no mês aberto seguinte**. Planos sem limite de usos entram no rateio como os demais.
>
> ⚠ A DEFINIR (premissas da spec 0030, não bloqueantes): pool único de mensalidades por barbearia e percentual base no rateio — impacto: cálculo — dono: Bruno Lucildo

## 7. Métricas de sucesso

> ⚠ A DEFINIR: métricas ou marcos de sucesso do portfolio — impacto: definição de pronto do MVP — dono: Bruno Lucildo

## 8. Decisões em aberto (resumo)

Ver as marcas `A DEFINIR` acima e a seção "Decisões e premissas". Pendências de outros documentos estão em cada um deles.

## Decisões e premissas

| Item | Estado | Origem | Impacto | Dono (se pendente) |
| --- | --- | --- | --- | --- |
| Produto é projeto de portfolio, sem uso profissional, sem prazo, solo, planos gratuitos | decidido | R1/R2, 2026-12-22 | processo e infraestrutura | — |
| Perfis Cliente, Barbeiro e Administrador | decidido | contexto inicial §2 | permissões | — |
| Multi-tenant desde o início; barbearia criada manualmente; cliente entra por código ou link | decidido | confirmação 2026-12-22 e R8 | modelo de dados e onboarding | — |
| MVP = Fases 1 a 3 com app básico | decidido | R8, 2026-12-22 | ordem das specs | — |
| Fora de escopo: marketplace, folha, nota fiscal, pagamento presencial | decidido | R1, 2026-12-22 | limites de escopo | — |
| Comissão entra com a Fase 3, regra por barbeiro com exceção por serviço, rateio em plano | decidido | R2, 2026-12-22 | módulo `financeiro` | — |
| Só assinatura é cobrada pelo app | decidido | R2, 2026-12-22 | módulo `pagamentos` | — |
| Uma assinatura ativa por vez por cliente na mesma barbearia | decidido | R8, 2026-12-22 | modelo de assinatura | — |
| Critério de sucesso do portfolio | A DEFINIR | R1 | definição de pronto | Bruno Lucildo |
| Significado de "app básico" | A DEFINIR | R8 | escopo mobile | Bruno Lucildo |
| Cancelamento até 2 horas antes; reagendamento aprovado pelo administrador; status inicial Agendado; "qualquer profissional" por menor carga; intervalo de início por serviço | decidido | quiz da Fase 2, 2026-12-22 | fluxo de agenda | — |
| Créditos de plano, troca de plano, rateio, arredondamento e ajuste pós-fechamento | decidido (pool e percentual base do rateio: premissas em validação) | quiz da Fase 3, 2026-12-22 | cálculo financeiro | Bruno Lucildo (só as premissas) |
| Registro manual de pagamento vale para mensalidades; app não processa serviço avulso | decidido | confirmação G4, 2026-12-22 | escopo de `pagamentos` | — |
