import type { ErroApi } from '@corteo/cliente-api';

function descreverEspera(segundos: number | null): string {
  if (segundos === null) return 'alguns minutos';
  if (segundos < 60) return segundos === 1 ? '1 segundo' : `${segundos} segundos`;
  const minutos = Math.ceil(segundos / 60);
  return minutos === 1 ? '1 minuto' : `${minutos} minutos`;
}

/** Mensagem das falhas que não são de campo. Nunca repassa o texto bruto da API. */
export function mensagemDeErro(erro: ErroApi): string {
  switch (erro.tipo) {
    case 'bloqueado':
      return `Muitas tentativas. Tente novamente em ${descreverEspera(erro.segundos)}.`;
    case 'credenciais_invalidas':
      return 'E-mail ou senha incorretos.';
    case 'validacao':
      return 'Confira os dados informados.';
    default:
      return 'Não foi possível falar com o servidor. Tente novamente em instantes.';
  }
}
