/** Porta do relógio: regras de tempo (expiração, `iat`/`exp`) usam isto, nunca `now()` do banco. */
export abstract class Relogio {
  abstract agora(): Date;
}
