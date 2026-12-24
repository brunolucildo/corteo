import type { ErroApi } from '@corteo/cliente-api';

export const HORARIO_OCUPADO = 'Esse horário acabou de ser ocupado.';
export const CADASTRO_DESATIVADO =
  'Seu cadastro de cliente nesta barbearia está desativado. Fale com a barbearia.';
export const ACESSO_MUDOU = 'Seu acesso a essa barbearia mudou.';
export const ENVIO_INCERTO =
  'Não foi possível confirmar se o agendamento foi feito. Tente novamente: ele não será criado em dobro.';
export const ENVIO_ANTERIOR_INCERTO =
  'O envio anterior não teve resposta e pode ter criado um agendamento. Confira com a barbearia antes de confirmar outro.';
export const OBSERVACOES_LONGAS = 'As observações passam de 300 caracteres. Encurte o texto.';

/** Passo que resolve a recusa; `resumo`: continua na própria tela. */
export type Destino = 'servicos' | 'profissional' | 'horario' | 'resumo';

const POR_CAMPO: Record<string, { mensagem: string; destino: Destino }> = {
  clienteId: { mensagem: CADASTRO_DESATIVADO, destino: 'resumo' },
  servicoIds: {
    mensagem: 'Um dos serviços escolhidos não está mais disponível. Escolha os serviços de novo.',
    destino: 'servicos',
  },
  profissionalId: {
    mensagem: 'Esse profissional não está mais disponível. Escolha outro.',
    destino: 'profissional',
  },
  inicio: { mensagem: 'Esse horário não está mais disponível. Escolha outro.', destino: 'horario' },
  observacoes: { mensagem: OBSERVACOES_LONGAS, destino: 'resumo' },
};

/** O campo de uma recusa de regra, quando a API o informa. */
export const campoRecusado = (erro: ErroApi): string | undefined =>
  erro.tipo === 'validacao' ? erro.erros[0]?.campo : undefined;

/** Recusa da criação. Nunca repassa o texto da API. */
export function recusaDaCriacao(erro: ErroApi): { mensagem: string; destino: Destino } | null {
  if (erro.tipo === 'conflito') return { mensagem: HORARIO_OCUPADO, destino: 'horario' };
  return POR_CAMPO[campoRecusado(erro) ?? ''] ?? null;
}

/** Falha de uma consulta do fluxo. */
export function mensagemDaConsulta(erro: ErroApi): string {
  const conhecida = POR_CAMPO[campoRecusado(erro) ?? '']?.mensagem;
  if (conhecida) return conhecida;
  return erro.tipo === 'validacao'
    ? 'Não há horários para esta combinação. Volte e revise as escolhas.'
    : 'Não foi possível falar com o servidor. Tente novamente em instantes.';
}
