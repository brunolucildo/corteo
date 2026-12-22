import type { ResultadoSaude } from '@corteo/cliente-api';

export type EstadoTela = { tipo: 'carregando' } | ResultadoSaude;

export interface MensagemEstado {
  titulo: string;
  texto: string;
  tom: 'neutro' | 'sucesso' | 'erro';
}

/** Mensagens legíveis; nunca repassam detalhe técnico, URL ou identificador interno da API. */
export function mensagemDoEstado(estado: EstadoTela): MensagemEstado {
  switch (estado.tipo) {
    case 'carregando':
      return { titulo: 'Verificando…', texto: 'Consultando o estado da API.', tom: 'neutro' };
    case 'ok':
      return {
        titulo: 'API e banco disponíveis',
        texto: 'Tudo certo por aqui.',
        tom: 'sucesso',
      };
    case 'banco_indisponivel':
      return {
        titulo: 'Banco de dados indisponível',
        texto: 'A API respondeu, mas não consegue acessar o banco. Tente novamente em instantes.',
        tom: 'erro',
      };
    case 'api_indisponivel':
      return {
        titulo: 'API indisponível',
        texto: 'Não foi possível falar com a API. Tente novamente em instantes.',
        tom: 'erro',
      };
  }
}

export type SituacaoComponente = 'ok' | 'indisponivel';

const ROTULOS_SITUACAO: Record<SituacaoComponente, string> = {
  ok: 'Disponível',
  indisponivel: 'Indisponível',
};

export interface LinhaComponente {
  nome: string;
  situacao: string;
}

/** Lê os componentes do contrato tipado: renomear ou remover campos na API quebra a compilação aqui. */
export function componentesDoEstado(estado: EstadoTela): LinhaComponente[] {
  switch (estado.tipo) {
    case 'ok':
      return [
        { nome: 'API', situacao: ROTULOS_SITUACAO[estado.dados.componentes.api] },
        { nome: 'Banco de dados', situacao: ROTULOS_SITUACAO[estado.dados.componentes.banco] },
      ];
    case 'banco_indisponivel':
      return [
        { nome: 'API', situacao: ROTULOS_SITUACAO[estado.problema.componentes.api] },
        { nome: 'Banco de dados', situacao: ROTULOS_SITUACAO[estado.problema.componentes.banco] },
      ];
    case 'carregando':
    case 'api_indisponivel':
      return [];
  }
}
