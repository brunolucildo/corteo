import type { ErroApi } from '@corteo/cliente-api';
import { mensagemGeral } from '../sessao/mensagens';

/** Mensagem para a linha de um item: a do campo, quando a API informa (400/409). */
export function mensagemDaLinha(erro: ErroApi): string {
  if (erro.tipo === 'validacao' || erro.tipo === 'conflito') {
    const primeiro = erro.erros[0];
    if (primeiro) return primeiro.mensagem;
  }
  return mensagemGeral(erro);
}
