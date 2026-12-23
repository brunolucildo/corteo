import type { Papel } from '../../../shared/autenticacao/papel.js';

export interface EstadoVinculo {
  id: string;
  papel: Papel;
  ativo: boolean;
}

/** Só os campos informados mudam. */
export interface MudancaAcesso {
  papel?: Papel | undefined;
  ativo?: boolean | undefined;
}

export type DecisaoAlteracao =
  | { tipo: 'ator_sem_permissao' }
  | { tipo: 'alvo_inexistente' }
  | { tipo: 'sem_mudanca' }
  | { tipo: 'ultimo_administrador' }
  | { tipo: 'alterar'; anterior: EstadoVinculo; novo: EstadoVinculo };

const administra = (v: EstadoVinculo): boolean => v.ativo && v.papel === 'administrador';

/**
 * Decide a alteração pelo estado FINAL (spec 0005, R7 e R8). `vinculos` precisa conter o alvo (se
 * existir) e TODOS os administradores ativos da barbearia, lidos sob trava.
 */
export function decidirAlteracao(
  vinculos: readonly EstadoVinculo[],
  atorId: string,
  alvoId: string,
  mudanca: MudancaAcesso,
): DecisaoAlteracao {
  if (!vinculos.some((v) => v.id === atorId && administra(v))) {
    return { tipo: 'ator_sem_permissao' };
  }
  const anterior = vinculos.find((v) => v.id === alvoId);
  if (!anterior) return { tipo: 'alvo_inexistente' };
  const novo: EstadoVinculo = {
    id: anterior.id,
    papel: mudanca.papel ?? anterior.papel,
    ativo: mudanca.ativo ?? anterior.ativo,
  };
  if (novo.papel === anterior.papel && novo.ativo === anterior.ativo) {
    return { tipo: 'sem_mudanca' };
  }
  const restaAdministrador = vinculos.some((v) => administra(v.id === alvoId ? novo : v));
  if (!restaAdministrador) return { tipo: 'ultimo_administrador' };
  return { tipo: 'alterar', anterior, novo };
}
