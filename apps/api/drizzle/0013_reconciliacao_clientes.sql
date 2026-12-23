-- Spec 0009 (R4): cadastro para os vínculos de cliente que já existiam (ativos ou não). Copia SÓ o nome
-- da conta. Só insere: quem já tem cadastro é ignorado. Mesma regra da CLI `cliente:reconciliar`.
WITH criados AS (
  INSERT INTO "cliente" ("tenant_id", "conta_id", "nome", "ativo", "criado_em", "atualizado_em")
  SELECT v."tenant_id", v."conta_id", n."nome", true, now(), now()
    FROM "vinculo" v
    JOIN "conta" c ON c."id" = v."conta_id"
   CROSS JOIN LATERAL (
     SELECT btrim(left(btrim(regexp_replace(normalize(c."nome", NFC), '[\u0001-\u0020\u007f-\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+', ' ', 'g')), 120)) AS "nome"
   ) n
   WHERE v."papel" = 'cliente' AND n."nome" <> ''
  ON CONFLICT ("tenant_id", "conta_id") WHERE conta_id IS NOT NULL DO NOTHING
  RETURNING "tenant_id", "id"
)
INSERT INTO "auditoria" ("tenant_id", "grupo", "acao", "ator_tipo", "alvo_tipo", "alvo_id", "ocorrida_em")
SELECT "tenant_id", 'clientes', 'cliente.criado', 'cli', 'cliente', "id", now() FROM criados;
