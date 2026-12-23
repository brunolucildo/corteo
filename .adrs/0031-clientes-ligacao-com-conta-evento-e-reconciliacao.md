# 0031 — Clientes: ligação com a conta, consumidor do evento, reconciliação e máscara

- **Status:** proposto
- **Data:** 2026-12-23

## Contexto
A spec 0009 cria o cadastro de clientes por barbearia, com dados pessoais (nome, telefone, e-mail, CPF e data de nascimento), criado à mão pelo administrador ou quando uma conta ganha vínculo de cliente (evento `VinculoDeClienteCriado`, ADR 0025). O evento é em processo e não tem garantia de entrega (a tabela e o job são da spec 0020). Itens marcados como **premissa não confirmada** valem até o responsável aceitar este ADR.

## Decisão
1. **Modelo:** `cliente` é da barbearia (`tenant_id`, RLS), ligado ou não a uma conta. `conta_id` anulável, FK composta `(tenant_id, conta_id)` para `vinculo`, único por barbearia e **imutável** para a aplicação. CPF único por barbearia, **incluindo inativos**. Sem `DELETE`.
2. **Consumidor idempotente:** `GarantirClienteDaConta`, assinado pelo `ClientesModule` em `onModuleInit`, insere com `ON CONFLICT DO NOTHING` no índice da conta. O evento ganhou `atorContaId` (ator da auditoria). A falha não desfaz o vínculo; o publicador registra só o nome do evento e o tipo do erro.
3. **Contrato entre módulos:** `identidade-acesso` exporta `ConsultarNomeDaConta.executar(tx, …)`, que devolve **só o nome**, e só de conta com vínculo na barbearia.
4. **Reconciliação:** a migration `0013` cria os cadastros dos vínculos de cliente existentes e a CLI `cliente:reconciliar` (papel administrativo, idempotente) recupera eventos perdidos.
5. **Nome copiado da conta:** saneado (NFC; espaços e controles viram um espaço; até 120) pela mesma regra no domínio, na `0013` e na CLI, para o cadastro automático não falhar. O formulário continua recusando controles. Sem nome que sobre, não há cadastro.
6. **Privacidade e permissões:** rotas só para o administrador; CPF mascarado (`***.***.***-NN`) na lista, na criação e na edição, e completo só em `GET /v1/clientes/{id}`; `contaId` nunca sai; auditoria só com identificadores e **nomes** de campos.

**Premissas não confirmadas (P1 a P10 do plano 0009):**
- P1: entrar por código **nunca** se liga a um cadastro manual, nem com e-mail igual (os e-mails não são verificados; ligar exporia telefone e CPF a outra pessoa). Pode haver duplicata; associar ou fundir fica no backlog.
- P2: o cadastro automático copia só o nome.
- P3: cadastro e vínculo têm estados independentes; voltar a ser cliente não duplica nem reativa.
- P4: CPF único também entre inativos; limpar o campo o libera.
- P5: telefone em E.164 (sem `+`, só brasileiro com DDD); telefone, e-mail e nome podem se repetir.
- P6: nascimento de 1900-01-01 até hoje no fuso da barbearia.
- P7: a lista mostra telefone e e-mail, não o nascimento.
- P8: a busca não cobre CPF e diferencia acento (ADR 0028).
- P9: vale a última gravação; o ator não é reconfirmado na transação; a leitura do CPF não é auditada.
- P10: a reconciliação inclui vínculos inativos; o cadastro nasce ativo.

## Alternativas consideradas
| Alternativa | Prós | Contras | Por que não |
| --- | --- | --- | --- |
| Ligar ao cadastro manual pelo e-mail | evita duplicata | e-mail não verificado; expõe dado pessoal | risco maior que a duplicata (P1) |
| Cliente global, na conta | um cadastro por pessoa | quebra o isolamento e exclui quem não tem conta | o cliente é da barbearia (ADR 0005) |
| Criar o cadastro na transação do vínculo | sem perda | acopla `identidade-acesso` a `clientes` | contraria o ADR 0003 |
| Esperar a tabela de eventos (spec 0020) | entrega garantida | bloqueia a Fase 1 | a reconciliação cobre a perda |
| CPF completo na lista | menos cliques | exposição desnecessária | minimização |

## Consequências
- Positivas: cadastro sem depender da entrega do evento; dado sensível restrito a uma rota; contrato reutilizável pela agenda.
- Negativas: evento perdido só se corrige ao rodar a CLI (manual); duplicatas possíveis; a regra de saneamento existe em TypeScript e em SQL (provada igual por teste); finalidade, base legal e retenção seguem **A DEFINIR** (condição para dados reais, `COMPLIANCE.md`).
- Impacto: migrations `0012` e `0013`; módulo `clientes`; `identidade-acesso` e evento; telas web; specs 0011, 0014, 0026 e 0034.
