import type { ErroApi } from '@corteo/cliente-api';

/** Tempo de bloqueio em português ("15 minutos"); sem o dado, uma estimativa genérica. */
export function descreverEspera(segundos: number | null): string {
  if (segundos === null) return 'alguns minutos';
  if (segundos < 60) return segundos === 1 ? '1 segundo' : `${segundos} segundos`;
  const minutos = Math.ceil(segundos / 60);
  return minutos === 1 ? '1 minuto' : `${minutos} minutos`;
}

/** Mensagem para falhas que não são de campo. Nunca repassa o texto bruto da API. */
export function mensagemGeral(erro: ErroApi): string {
  switch (erro.tipo) {
    case 'bloqueado':
      return `Muitas tentativas. Tente novamente em ${descreverEspera(erro.segundos)}.`;
    case 'credenciais_invalidas':
      return 'E-mail ou senha incorretos.';
    case 'validacao':
      return 'Confira os dados informados.';
    case 'conflito':
      return 'Não foi possível concluir. Confira os dados informados.';
    case 'nao_autenticado':
      return 'Sua sessão terminou. Entre novamente.';
    case 'proibido':
      return 'Você não tem permissão para fazer isso.';
    case 'nao_encontrado':
      return 'Item não encontrado.';
    case 'indisponivel':
      return 'Não foi possível falar com o servidor. Tente novamente em instantes.';
  }
}
