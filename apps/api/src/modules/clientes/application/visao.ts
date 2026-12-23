import type { Cliente } from '../domain/cliente.js';
import { mascararCpf } from '../domain/cpf.js';

/** Forma de lista, criação e edição: CPF mascarado, sem data de nascimento e sem identificar a conta. */
export interface ClienteResumido {
  id: string;
  nome: string;
  telefone: string | null;
  email: string | null;
  cpfMascarado: string | null;
  ativo: boolean;
  temConta: boolean;
  criadoEm: Date;
  atualizadoEm: Date;
}

/** Só o detalhe tem o CPF completo e a data de nascimento. */
export type ClienteDetalhado = Omit<ClienteResumido, 'cpfMascarado'> & {
  cpf: string | null;
  dataNascimento: string | null;
};

export function resumirCliente(cliente: Cliente): ClienteResumido {
  return {
    id: cliente.id,
    nome: cliente.nome,
    telefone: cliente.telefone,
    email: cliente.email,
    cpfMascarado: cliente.cpf === null ? null : mascararCpf(cliente.cpf),
    ativo: cliente.ativo,
    temConta: cliente.contaId !== null,
    criadoEm: cliente.criadoEm,
    atualizadoEm: cliente.atualizadoEm,
  };
}

export function detalharCliente(cliente: Cliente): ClienteDetalhado {
  const { contaId, ...dados } = cliente;
  return { ...dados, temConta: contaId !== null };
}
