import { afterEach, describe, expect, it, vi } from 'vitest';
import { criarClienteApi, type ArmazenamentoRenovacao } from './index';

// 422 é regra de negócio com pedido bem formado: o cliente o entrega como `validacao`, para a tela
// mostrar junto do campo (spec 0012, §3 item 8). Dados FICTÍCIOS.

const BASE = 'http://api.teste';
const RENOVAR = '/v1/autenticacao/renovar';
const SERVICOS = '/v1/servicos';
const BARBEARIA = '11111111-1111-4111-8111-111111111111';

interface Chamada {
  caminho: string;
  metodo: string;
}

function json(corpo: unknown, status: number): Response {
  return new Response(JSON.stringify(corpo), {
    status,
    headers: { 'Content-Type': 'application/problem+json' },
  });
}

function armazenamento(inicial: string | null): ArmazenamentoRenovacao {
  let valor = inicial;
  return {
    ler: async () => valor,
    gravar: async (token) => {
      valor = token;
    },
    apagar: async () => {
      valor = null;
    },
  };
}

/** Rede de mentira: renovação sempre dá sessão; `SERVICOS` responde o que o teste manda. */
function rede(resposta: () => Response) {
  const chamadas: Chamada[] = [];
  vi.stubGlobal('fetch', async (requisicao: Request) => {
    const caminho = new URL(requisicao.url).pathname;
    chamadas.push({ caminho, metodo: requisicao.method });
    if (caminho === RENOVAR) {
      return json({ tokenAcesso: 'acesso-1', tokenRenovacao: 'refresh-2' }, 200);
    }
    if (caminho === SERVICOS) return resposta();
    throw new Error(`rota inesperada: ${caminho}`);
  });
  return chamadas;
}

const dados = {
  nome: 'Corte ficticio',
  categoriaId: '22222222-2222-4222-8222-222222222222',
  precoCentavos: 4000,
  duracaoMinutos: 30,
  tempoAdicionalMinutos: 0,
  intervaloInicioMinutos: 0,
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('erros de regra no cliente: 422 vira validacao', () => {
  it('422 com erros por campo: tipo validacao, com o campo e a mensagem', async () => {
    rede(() =>
      json(
        {
          status: 422,
          erros: [{ campo: 'intervaloInicioMinutos', mensagem: 'Use de 1 a 1440 minutos.' }],
        },
        422,
      ),
    );
    const cliente = criarClienteApi(BASE, {
      modo: 'corpo',
      armazenamento: armazenamento('refresh-1'),
    });

    const resultado = await cliente.criarServico(BARBEARIA, dados);

    expect(resultado).toEqual({
      ok: false,
      erro: {
        tipo: 'validacao',
        erros: [{ campo: 'intervaloInicioMinutos', mensagem: 'Use de 1 a 1440 minutos.' }],
      },
    });
  });

  it('422 sem corpo reconhecível ainda é validacao (lista vazia), nunca indisponivel', async () => {
    rede(() => new Response(null, { status: 422 }));
    const cliente = criarClienteApi(BASE, {
      modo: 'corpo',
      armazenamento: armazenamento('refresh-1'),
    });

    const resultado = await cliente.criarServico(BARBEARIA, dados);

    expect(resultado).toEqual({ ok: false, erro: { tipo: 'validacao', erros: [] } });
  });

  it('400 continua validacao, e 500 continua indisponivel', async () => {
    const cliente = criarClienteApi(BASE, {
      modo: 'corpo',
      armazenamento: armazenamento('refresh-1'),
    });

    rede(() => json({ status: 400, erros: [] }, 400));
    expect(await cliente.criarServico(BARBEARIA, dados)).toEqual({
      ok: false,
      erro: { tipo: 'validacao', erros: [] },
    });

    rede(() => json({ status: 500 }, 500));
    expect(await cliente.criarServico(BARBEARIA, dados)).toEqual({
      ok: false,
      erro: { tipo: 'indisponivel' },
    });
  });
});
