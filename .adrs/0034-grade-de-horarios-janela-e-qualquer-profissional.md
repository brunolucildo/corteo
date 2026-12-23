# 0034 — Horários disponíveis: grade de inícios, janela do cliente, "qualquer profissional" e leituras em lote

- **Status:** proposto
- **Data:** 2026-12-23

## Contexto

A spec 0012 oferece inícios livres a partir da disponibilidade configurada (ADR 0030) e dos
agendamentos existentes (ADR 0033), e permite criar sem escolher o profissional. O que é oferecido
precisa ser aceito pela criação, e um candidato pode ser perdido entre a escolha e a gravação.

## Decisão

1. **Grade.** Os inícios partem do começo de cada faixa da jornada (faixas contíguas são unidas), em
   passos de **minutos locais**, e são convertidos para instante por `primeiroInstante`. Intervalo,
   bloqueio e agendamento removem inícios, mas não deslocam a grade. No horário de verão, a hora
   inexistente é descartada e a hora repetida vale só na primeira ocorrência. O passo é o maior
   `intervalo_inicio_minutos` dos serviços (padrão 15, de 1 a 1440).
2. **Janela do cliente.** `agora + 1 h <= início <= agora + 7 × 24 h`, limites inclusos, na consulta
   e na criação (conferida depois das travas). Administrador e barbeiro não têm essa janela; ninguém
   consulta nem cria no passado.
3. **A criação não exige a grade.** As regras de criação continuam as da 0011, mais a janela. Todo
   início oferecido é aceito, mas um início fora da grade (p. ex. 10:07) também é.
4. **"Qualquer profissional".** `profissionalId: "qualquer"`. Candidatos são os ativos que executam
   todos os serviços e estão livres, ordenados por menos agendamentos não cancelados na data local,
   depois `criado_em` e `id`. **Uma transação nova por candidato** (o `23P01` aborta a transação e o
   executor não usa savepoint). Passa ao próximo em conflito ou em recusa do próprio profissional
   (`ProfissionalIndisponivelError`); esgotada a lista depois da leitura inicial, `409`. Quando a
   leitura inicial não acha quem execute ou esteja na jornada, `422`; ocupados, `409`. O resumo da
   idempotência guarda `"qualquer"`, nunca o atribuído.
5. **Leituras em lote sem trava na consulta.** Jornada, exceções e ocupações são lidas por lista de
   profissionais (`lerEmLote`, `horariosDe`, `ocupacoes`), com `inicio` limitado dos dois lados
   (folga de 48 h) para usar `agendamento_profissional_idx`. Contratos novos recebem a `tx`:
   `ServicosDaBarbearia.lerParaConsulta`, `ProfissionaisDaBarbearia.consultar`, `candidatos` e
   `horariosDe`, e `ClientesDaBarbearia.estaAtivo`.

## Alternativas consideradas

| Alternativa | Prós | Contras | Por que não |
| --- | --- | --- | --- |
| Grade ancorada no relógio ou no fim de cada ocupação | menos buracos na agenda | os horários mudam a cada agendamento ou bloqueio | a oferta previsível foi preferida (premissa) |
| Exigir a grade na criação | API e oferta idênticas | o administrador perderia o encaixe e a 0014 e a 0017 herdariam a regra | nenhuma spec pede |
| Uma transação com savepoint por candidato | menos idas ao banco | o executor não aceita savepoint | mudaria o ADR 0020 |
| Travar todos os candidatos e escolher | carga exata | serializa a agenda da barbearia | o banco já impede a sobreposição |
| Gravar os horários livres em tabela | consulta trivial | precisa recalcular a cada mudança | o cálculo medido é rápido |

## Consequências

- Encerra a lacuna temporária da janela do cliente registrada na 0011.
- A carga do dia é lida sem trava: dois pedidos simultâneos podem escolher pela mesma contagem.
- Com muitos candidatos disputados, cada tentativa pode esperar até 2 s pela trava e virar `503`;
  repetir com a mesma chave é seguro.
- Medição com PostgreSQL real em contêiner, 20 profissionais e passo de 1 minuto: **21 a 23 ms** (em um dia com horários livres; agenda lotada não foi medida), com
  **13 consultas**, número que não cresce com os profissionais. O plano de `ocupacoes` **depende das
  estatísticas** da tabela: o uso do índice foi conferido com dados e `analyze`; não há limite de
  tempo garantido em produção.
- A consulta usa a duração **atual** e recusa serviço inativo: a 0014 e a 0017 precisam tratar itens
  mantidos, e a 0015 deve reconsultar também em `422` (o início pode vencer entre ver e confirmar).
