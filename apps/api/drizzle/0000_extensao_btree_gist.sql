-- Migration inicial (spec 0001): habilita btree_gist, exigida pela restrição de exclusão
-- de agenda (ADR 0009). Sem tabela de negócio.
CREATE EXTENSION IF NOT EXISTS btree_gist;
