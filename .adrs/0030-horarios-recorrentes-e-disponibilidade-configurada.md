# 0030 — Horários recorrentes em minutos locais e disponibilidade configurada

- **Status:** proposto
- **Data:** 2026-12-23

## Contexto
A spec 0008 guarda jornada, intervalos e exceções do profissional e calcula quando ele pode receber agendamentos (`BUSINESS.md` §6.1). A Fase 2 combina esse resultado com os agendamentos e a restrição de exclusão (ADR 0009). Uma regra "toda segunda às 09:00" não é um instante: ela precisa continuar valendo às 09:00 quando o horário de verão muda. Itens marcados como **premissa não confirmada** valem até o responsável aceitar este ADR.

## Decisão
1. **Representação:** horas em **minutos locais** desde a meia-noite (`integer`, 0 a 1440; 1440 é `24:00`) e datas sem fuso (`date`). Nenhuma regra guarda instante UTC. O fuso é o da barbearia (IANA), lido na mesma transação pelo contrato do núcleo `ConsultarFusoDaBarbearia`.
2. **Só `Intl`**, sem biblioteca de datas: `apps/api/src/shared/fuso.ts` (`primeiroInstante`, `minutoLocal`, `dataLocal`).
3. **Horário de verão (premissa P10):** uma hora local vira o **primeiro instante em que o relógio local é maior ou igual a ela**. Hora inexistente avança para o fim do salto; hora repetida usa a primeira ocorrência; janela que fica vazia deixa de existir.
4. **Contrato de disponibilidade configurada:** `calcularDisponibilidadeConfigurada(regras, data, fuso)`, função pura em `profissionais/domain/horarios/`. Folga ou ausência zera o dia; senão, unem-se as faixas contíguas e subtraem-se intervalos e bloqueios. Trechos são `[inicio, fim)`. Cada janela traz `inicio` e `fim` em `HH:MM` local e `inicioEm` e `fimEm` como instantes. Não considera agendamentos nem duração de serviço.
5. **Trava do profissional:** toda escrita de horário trava a linha do profissional (`RepositorioProfissional.travar`, `FOR NO KEY UPDATE`) antes de validar. **A spec 0011 (agendamentos) deve travar o mesmo profissional, do mesmo modo, antes de conferir a disponibilidade e gravar o agendamento**; sem isso, um agendamento e uma exceção simultâneos não se enxergam.

**Premissas não confirmadas:** a jornada não é versionada (alterar um dia substitui o anterior, e data passada usa a jornada atual); exceção removida é apagada de fato; minutos inteiros, sem granularidade mínima; nada cruza a meia-noite; faixas adjacentes são aceitas; até 10 faixas e 10 intervalos por dia; datas de 2000-01-01 a 2100-12-31.

## Alternativas consideradas
| Alternativa | Prós | Contras | Por que não |
| --- | --- | --- | --- |
| Instantes UTC recorrentes | comparação direta | o horário muda com o horário de verão ou com o fuso | a regra é de relógio local |
| `time` do PostgreSQL | tipo nativo | `24:00` e a aritmética exigem cuidado no driver (textos) | o inteiro é simples no domínio e no `CHECK` |
| `Temporal`, `luxon` ou `date-fns-tz` | API pronta para fusos | dependência relevante | `Intl` cobre as duas conversões necessárias |
| Materializar janelas por data | consulta simples | exige recalcular a cada mudança e um job | cálculo na leitura basta para até 7 dias |
| Restrição de exclusão nas regras | o banco barra sobreposição | não cobre a regra "intervalo dentro da jornada" | validação no domínio com o profissional travado |

## Consequências
- Positivas: regras estáveis frente ao horário de verão; contrato isolado e testável sem banco, reutilizável pela Fase 2.
- Negativas: a sobreposição só é barrada pela aplicação (quem escrever por outro caminho não tem proteção do banco); sem histórico de jornada; um bloqueio que cubra a hora repetida inteira remove as duas ocorrências (um que cubra só parte dela remove só a primeira), e um bloqueio inteiro dentro do salto pode deixar duas janelas encostadas; mudar o fuso da barbearia muda os instantes de todas as regras.
- Impacto: migration `0011`; núcleo (`FusoDaBarbearia`); módulo `profissionais`; rotas e telas de horários; specs 0011, 0012 e 0014 (R15).
