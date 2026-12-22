import createClient from 'openapi-fetch';
import type { components, paths } from './gerado/api';

export type { components, paths };
export type RespostaSaude = components['schemas']['RespostaSaudeDto'];
export type ProblemaSaude = components['schemas']['ProblemaSaudeDto'];

/** Resultado de consultar a saúde, já separado por estado (sem lançar exceção). */
export type ResultadoSaude =
  | { tipo: 'ok'; dados: RespostaSaude }
  | { tipo: 'banco_indisponivel'; problema: ProblemaSaude }
  | { tipo: 'api_indisponivel' };

/**
 * Cliente tipado da API. O tipo vem do OpenAPI gerado (`pnpm cliente:gerar`, não versionado):
 * mudar o contrato na API quebra a compilação de quem usa estas funções.
 */
export function criarClienteApi(baseUrl: string) {
  const cliente = createClient<paths>({ baseUrl });

  async function obterSaude(): Promise<ResultadoSaude> {
    try {
      const { data, error, response } = await cliente.GET('/v1/saude');
      if (data) return { tipo: 'ok', dados: data };
      if (response.status === 503 && error) return { tipo: 'banco_indisponivel', problema: error };
      return { tipo: 'api_indisponivel' };
    } catch {
      // Falha de rede (API fora, CORS): sem resposta HTTP.
      return { tipo: 'api_indisponivel' };
    }
  }

  return { obterSaude };
}

export type ClienteApi = ReturnType<typeof criarClienteApi>;
