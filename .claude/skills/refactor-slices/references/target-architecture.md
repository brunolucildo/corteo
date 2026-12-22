ESTADO: BLOQUEADO — itens pendentes: 7

# Arquitetura-alvo — Corteo

Fonte de verdade: `.docs/ARCHITECTURE.md` e `.docs/DEVELOPMENT.md`. Todo item pendente bloqueia a skill `refactor-slices`; o auditor não decide por conta própria. Se o código divergir desta referência, o código vence até a refatoração ser aplicada.

- **Aprovado por:** Bruno Lucildo em 2026-12-22
- **Origem de cada regra:** `ARCHITECTURE.md` seções 5.1 a 5.5 e ADR 0003 (aceito em 2026-12-22)

## 1. O que é uma fatia (vertical slice)

No Corteo, a unidade tratada como fatia é o **módulo do backend**, em `apps/api/src/modules/<modulo>/`. O escopo desta skill é somente `apps/api/src/modules`; `apps/web` e `apps/mobile` ficam fora.

Módulos aprovados: `identidade-acesso`, `clientes`, `profissionais`, `servicos`, `agendamentos`, `assinaturas`, `pagamentos`, `financeiro`, `notificacoes`. Cada módulo é organizado em camadas (seção 2).

⚠ A DEFINIR: confirmar que "fatia" para a `refactor-slices` equivale a "módulo" (o projeto escolheu camadas por módulo, não vertical slices) — impacto: o que o auditor classifica como unidade de refatoração

## 2. Camadas e regras de dependência

| Camada | Responsabilidade | Pode importar | Não pode importar |
| --- | --- | --- | --- |
| `domain` | regras de negócio, entidades e interfaces de repositório | apenas o próprio `domain` | `application`, `infrastructure`, `presentation`, frameworks, banco |
| `application` | casos de uso, um por fluxo | `domain` do próprio módulo; contratos públicos de outros módulos | `infrastructure`, `presentation` |
| `infrastructure` | implementações de repositório e adaptadores externos | `domain` e `application` do próprio módulo | `presentation` |
| `presentation` | controllers HTTP | `application` do próprio módulo | `infrastructure`, `domain` diretamente |

**Direção das dependências:** apontam para dentro. Entre módulos, a comunicação é feita só por **contrato público** do módulo (consultas) e por **eventos de domínio no mesmo processo** (efeitos colaterais). Nenhum módulo importa as camadas internas de outro (ADR 0003).

## 3. Layout-alvo de uma fatia

```text
apps/api/src/modules/<modulo>/
  domain/
  application/
  infrastructure/
  presentation/
```

O planner pode adaptar nomes ao domínio, mas **não pode** eliminar a separação aprovada nem as regras de mapeamento da seção 4.

⚠ A DEFINIR: onde vivem, dentro do módulo, o contrato público e os eventos de domínio — impacto: regra de importação entre módulos
⚠ A DEFINIR: subpastas e nomes de arquivos dentro de cada camada — impacto: layout que o planner deve produzir

## 4. Regras de mapeamento

| Regra | Descrição | Como verificar |
| --- | --- | --- |
| R1 | Um caso de uso por fluxo (um arquivo ou classe por caso de uso, na camada `application`) | o auditor lê o código e cita `arquivo:linha` |
| R2 | Controller sem regra de negócio: só traduz HTTP e chama um caso de uso | o auditor lê o código e cita `arquivo:linha` |
| R3 | Repositório: a interface fica no `domain` e a implementação, na `infrastructure` | o auditor lê o código e cita `arquivo:linha` |

Origem: `ARCHITECTURE.md` seção 5.3 (aprovadas em 2026-12-22).

⚠ A DEFINIR: ferramenta de verificação automática das regras de dependência (aprovada como gate-alvo, ainda não escolhida) — impacto: sem ela, a verificação depende da leitura do auditor

## 5. Contratos e adaptadores

- Interfaces de repositório ficam no `domain`; as implementações, na `infrastructure` (R3). O ORM (Drizzle) vive só na `infrastructure` (ADR 0007).
- O gateway de pagamento (Mercado Pago) fica atrás de uma interface no módulo `pagamentos` (ADR 0015).

⚠ A DEFINIR: como erros de sistemas externos são traduzidos para o domínio e como a composição das dependências é feita (injeção do NestJS) — impacto: padrão de adaptadores que o planner deve seguir

## 6. O que não é fatia (exceções válidas)

⚠ A DEFINIR: módulos ou códigos transversais que podem não seguir o padrão (por exemplo, código compartilhado) — impacto: o auditor poderia classificá-los como violação

## 7. Comportamento preservado

A refatoração é estrutural. Estes contratos **não podem mudar**:

Projeto novo, sem código nem contratos publicados: não há o que preservar ainda.

⚠ A DEFINIR: contratos intocáveis (rotas, validações, formato de erro, esquema de dados, eventos) — só podem ser declarados quando existirem e com o "sim" do responsável

Se um teste precisar mudar de asserção (e não só de import/caminho), a refatoração mudou comportamento: pare e reporte.

## 8. Documentação e ADR

Ao aplicar o padrão pela primeira vez:

1. O ADR do padrão já existe: `.adrs/0003-monolito-modular-em-camadas.md`. **Referencie-o** e acrescente só o que a aplicação trouxe de novo.
2. Atualize `.docs/DEVELOPMENT.md` e `.docs/ARCHITECTURE.md` para descrever o padrão e o layout.
3. Registre no plano e no relatório final.
