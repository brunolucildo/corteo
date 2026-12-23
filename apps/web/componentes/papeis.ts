import type { Papel } from '@corteo/cliente-api';

export const ROTULO_PAPEL: Record<Papel, string> = {
  cliente: 'Cliente',
  barbeiro: 'Barbeiro',
  administrador: 'Administrador',
};

export const PAPEIS = Object.keys(ROTULO_PAPEL) as Papel[];
