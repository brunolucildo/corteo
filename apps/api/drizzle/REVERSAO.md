# Reversão manual das migrations

O Drizzle Kit não gera "down" automático. Cada migration tem aqui o SQL de reversão, a ser
executado à mão (e conferido) por quem opera o banco. Em seguida, remova a linha correspondente
de `drizzle.__drizzle_migrations` se for reaplicar.

## 0000_extensao_btree_gist

```sql
-- Só funciona se nenhum objeto depender da extensão (ex.: a restrição de exclusão da agenda).
DROP EXTENSION IF EXISTS btree_gist;
```
