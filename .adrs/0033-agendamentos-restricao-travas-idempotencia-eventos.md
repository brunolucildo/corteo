# 0033 — Agendamentos: restrição de exclusão, ordem das travas, idempotência, tabela de eventos e 400 x 422

- **Status:** proposto
- **Data:** 2026-12-23

## Contexto

A spec 0011 cria o núcleo do agendamento: um horário de um profissional não pode ser vendido duas vezes,
a mesma requisição pode chegar repetida e o fato precisa ser entregue mais tarde a um job (spec 0020).

## Decisão

1. **Sobreposição decidida pelo banco.** `agendamento_sem_sobreposicao`: `EXCLUDE USING gist` por
   `(tenant_id, profissional_id, tstzrange(inicio, fim, '[)'))`, com `WHERE status <> 'cancelado'`
   (usa a `btree_gist` da migration 0000). Não há consulta prévia de conflito: o `23P01` vira `409`
   com mensagem fixa e sem `cause`.
2. **Ordem global das travas:** chave de idempotência (quando enviada), agendamento, depois profissionais (por id), serviços (por id) e
   cliente. A criação trava o profissional em `FOR NO KEY UPDATE` e os serviços e o cliente em
   `FOR SHARE`. As specs 0014, 0017 e 0019 seguem a mesma ordem. Espera acima de 2 s vira `503`.
3. **Idempotência no próprio agendamento.** Cabeçalho `Idempotency-Key` opcional, único por
   `(barbearia, conta, chave)`, com o SHA-256 do pedido. A repetição devolve o agendamento existente
   (`201`, estado atual, sem novo evento nem auditoria); outro conteúdo é `422`. A chave não expira.
   Recusas não a guardam. `pg_advisory_xact_lock` sobre barbearia, conta e chave serializa repetições
   simultâneas.
4. **Tabela `evento_dominio`** (migration 0015), gravada na mesma transação do fato, com os sete campos
   `agendamentoId`, `clienteId`, `profissionalId`, `inicio`, `fim`, `atorContaId` e `atorPapel`, sem
   texto livre. A aplicação só lê e insere. O controle de consumo fica com a spec 0020.
5. **`400` x `422`:** `400` é pedido malformado (campo ausente, tipo, formato, limite estrutural);
   `422` é pedido bem formado que uma regra de negócio recusa (tamanho de texto livre, passado,
   disponibilidade, prazo, situação, chave reutilizada). `409` fica para a sobreposição e `403`/`404`
   para permissão e escopo.
6. **Itens são cópia do momento** (nome, preço, duração, adicional) e o histórico de situação é só de
   inserção; a aplicação não apaga agendamento e só altera `status`, `motivo_cancelamento` e
   `atualizado_em`.

## Alternativas consideradas

| Alternativa | Prós | Contras | Por que não |
| --- | --- | --- | --- |
| Só consultar o conflito antes de inserir | mensagem mais rica | corrida entre consultar e inserir | não garante a regra |
| Só travar o profissional, sem restrição | sem GiST | qualquer outro caminho de escrita fura a regra | a garantia tem de estar no banco |
| Tabela própria de chaves de idempotência com prazo | permite expirar | outra tabela e um job de limpeza antes da 0020 | sem ganho hoje |
| Publicar o evento só em memória | simples | evento perdido se o processo cair | a 0020 precisa de entrega |
| `400` para toda recusa | um status a menos | o cliente não separa erro de formato de regra | telas tratam os dois de formas diferentes |

## Consequências

- Um `23P01` aborta a transação: o "qualquer profissional" da spec 0012 precisa de uma transação nova
  por candidato.
- A tabela de agendamento cresce com as chaves, que ficam enquanto o agendamento existir; a retenção
  segue `A DEFINIR`.
- `evento_dominio` acumula linhas até a spec 0020.
- Até a spec 0012, a API não limita a janela em que o cliente pode marcar.
