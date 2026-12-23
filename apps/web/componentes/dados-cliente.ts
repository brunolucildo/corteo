import type { ClienteDetalhado, DadosCliente, MudancaCliente } from '@corteo/cliente-api';

export const CAMPOS = ['nome', 'telefone', 'email', 'cpf', 'dataNascimento'] as const;
export type Campo = (typeof CAMPOS)[number];
export type Valores = Record<Campo, string>;
export type Erros = Partial<Record<Campo, string>>;

/** Aviso mostrado antes de desativar. */
export const ADVERTENCIA_DESATIVAR =
  'Desativar não apaga os dados do cliente nem tira o acesso da conta dele.';

export const ehCampo = (nome: string): nome is Campo =>
  (CAMPOS as readonly string[]).includes(nome);

/** 11 dígitos como `000.000.000-00`. */
export const formatarCpf = (cpf: string): string =>
  cpf.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4');

/** Número brasileiro em E.164 como `(00) 00000-0000`; os demais ficam como gravados. */
export const formatarTelefone = (telefone: string): string =>
  telefone.replace(/^\+55(\d{2})(\d{4,5})(\d{4})$/, '($1) $2-$3');

// Data de calendário: formatada em UTC para o fuso do navegador não trocar o dia.
const DATA = new Intl.DateTimeFormat('pt-BR', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  timeZone: 'UTC',
});

/** `AAAA-MM-DD` como `DD/MM/AAAA`. */
export const formatarData = (data: string): string => DATA.format(new Date(`${data}T00:00:00Z`));

export function valoresIniciais(cliente: ClienteDetalhado | null): Valores {
  return {
    nome: cliente?.nome ?? '',
    telefone: cliente?.telefone ?? '',
    email: cliente?.email ?? '',
    cpf: cliente?.cpf ? formatarCpf(cliente.cpf) : '',
    dataNascimento: cliente?.dataNascimento ?? '',
  };
}

/** Só o que se confere na tela; o formato dos opcionais é validado pela API, campo a campo. */
export function validarFormulario(valores: Valores): Erros {
  return valores.nome.trim() === '' ? { nome: 'Informe o nome do cliente.' } : {};
}

const opcional = (texto: string): string | null => (texto.trim() === '' ? null : texto.trim());

export function dadosDoFormulario(valores: Valores): DadosCliente {
  return {
    nome: valores.nome.trim(),
    telefone: opcional(valores.telefone),
    email: opcional(valores.email),
    cpf: opcional(valores.cpf),
    dataNascimento: opcional(valores.dataNascimento),
  };
}

/** Só os campos que o usuário mudou; vazio limpa o opcional (`null`). */
export function alteracoesDoCliente(iniciais: Valores, valores: Valores): MudancaCliente {
  const dados = dadosDoFormulario(valores);
  return Object.fromEntries(
    CAMPOS.filter((campo) => valores[campo].trim() !== iniciais[campo].trim()).map((campo) => [
      campo,
      dados[campo],
    ]),
  );
}
