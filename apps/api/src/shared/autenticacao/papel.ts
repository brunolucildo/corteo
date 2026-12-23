/** Papéis fixos do vínculo conta–barbearia (ADR 0005, spec 0005): um papel por vínculo. */
export const PAPEIS = ['cliente', 'barbeiro', 'administrador'] as const;

export type Papel = (typeof PAPEIS)[number];
