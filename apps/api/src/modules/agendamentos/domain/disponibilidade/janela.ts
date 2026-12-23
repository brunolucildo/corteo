import type { Papel } from '../../../../shared/autenticacao/papel.js';

/** O cliente agenda de 1 hora à frente até 7 dias, limites inclusos (spec 0012, R5). */
export const DIAS_DA_JANELA_DO_CLIENTE = 7;
const HORA = 3_600_000;
const ANTECEDENCIA_MINIMA = HORA;
const ALCANCE_MAXIMO = DIAS_DA_JANELA_DO_CLIENTE * 24 * HORA;

export const MENSAGEM_JANELA = 'Agende com no mínimo 1 hora e no máximo 7 dias de antecedência.';

export function dentroDaJanelaDoCliente(inicio: Date, agora: Date): boolean {
  const antecedencia = inicio.getTime() - agora.getTime();
  return antecedencia >= ANTECEDENCIA_MINIMA && antecedencia <= ALCANCE_MAXIMO;
}

/** Ninguém no passado; só o cliente tem a janela. */
export function inicioPermitido(inicio: Date, agora: Date, papel: Papel): boolean {
  return inicio > agora && (papel !== 'cliente' || dentroDaJanelaDoCliente(inicio, agora));
}
