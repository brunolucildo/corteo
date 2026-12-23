import type { Assinante, Destino } from './contrato.js';

/** Filtro único (spec 0013, R4 e R8): a barbearia primeiro, e nega por padrão. */
export function podeReceber(assinante: Assinante, destino: Destino): boolean {
  if (assinante.barbeariaId !== destino.barbeariaId) return false;
  switch (destino.tipo) {
    case 'barbearia':
      return true;
    case 'conta':
      // Destino conta ignora o papel.
      return assinante.contaId === destino.contaId;
    case 'agendamento':
      if (assinante.papel === 'administrador') return true;
      if (assinante.papel === 'barbeiro') {
        return (
          assinante.profissionalId !== undefined &&
          destino.profissionalIds.includes(assinante.profissionalId)
        );
      }
      return assinante.clienteId !== undefined && assinante.clienteId === destino.clienteId;
    default:
      return false;
  }
}
