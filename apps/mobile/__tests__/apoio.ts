import { jest } from '@jest/globals';
import { fireEvent, renderRouter, screen } from 'expo-router/testing-library';

/** Estado do cofre e da API falsos. Só dados fictícios. */
export const guardado = new Map<string, string>();

/** Operações do cofre falso que devem falhar. */
export const cofreFalho = { ler: false, apagar: false };

export const EMAIL = 'pessoa@exemplo.invalid';
export const SENHA = 'Senha#123';

export interface Chamada {
  metodo: string;
  caminho: string;
  corpo: string;
  barbearia: string | null;
}

export type Rota = () => Response | Promise<Response>;

export function json(corpo: unknown, status = 200, cabecalhos: Record<string, string> = {}) {
  return new Response(JSON.stringify(corpo), {
    status,
    headers: { 'Content-Type': 'application/json', ...cabecalhos },
  });
}

export const semRede: Rota = () => Promise.reject(new TypeError('sem rede'));

export const AURORA = { barbeariaId: 'b-1', barbeariaNome: 'Barbearia Aurora', papel: 'cliente' };
export const BRISA = { barbeariaId: 'b-2', barbeariaNome: 'Barbearia Brisa', papel: 'barbeiro' };

export const vinculos = (...itens: unknown[]): Rota => {
  return () => json({ itens });
};

export const rotasPadrao: Record<string, Rota> = {
  '/v1/saude': () => json({ estado: 'ok', componentes: { api: 'ok', banco: 'ok' } }),
  '/v1/autenticacao/cadastro': () => json({ id: '1', nome: 'Pessoa Ficticia', email: EMAIL }, 201),
  '/v1/autenticacao/entrar': () => json({ tokenAcesso: 'acesso-1', tokenRenovacao: 'refresh-1' }),
  '/v1/autenticacao/renovar': () => json({ tokenAcesso: 'acesso-2', tokenRenovacao: 'refresh-2' }),
  '/v1/autenticacao/sair': () => new Response(null, { status: 204 }),
  'GET /v1/vinculos': vinculos(AURORA),
  '/v1/servicos': () => json({ itens: [], pagina: 1, tamanho: 1, total: 0 }),
};

/** Cada rota é achada por `MÉTODO caminho` ou só pelo caminho. */
export function simularApi(rotas: Record<string, Rota> = {}): Chamada[] {
  const chamadas: Chamada[] = [];
  const tabela = { ...rotasPadrao, ...rotas };
  jest.spyOn(globalThis, 'fetch').mockImplementation(async (entrada) => {
    const requisicao = entrada as Request;
    const caminho = new URL(requisicao.url).pathname;
    const metodo = requisicao.method;
    chamadas.push({
      metodo,
      caminho,
      corpo: await requisicao.clone().text(),
      barbearia: requisicao.headers.get('X-Barbearia'),
    });
    const rota = tabela[`${metodo} ${caminho}`] ?? tabela[caminho];
    if (!rota) throw new Error(`rota inesperada: ${metodo} ${caminho}`);
    return rota();
  });
  return chamadas;
}

/** Abre o app inteiro, com as mesmas rotas de `app/`. */
export function abrirApp() {
  return renderRouter('./app');
}

export async function preencher(rotulo: string, valor: string) {
  await fireEvent.changeText(await screen.findByLabelText(rotulo), valor);
}

export async function tocar(nome: string) {
  await fireEvent.press(await screen.findByRole('button', { name: nome }));
}

export async function entrar() {
  await preencher('E-mail', EMAIL);
  await preencher('Senha', SENHA);
  await tocar('Entrar');
}
