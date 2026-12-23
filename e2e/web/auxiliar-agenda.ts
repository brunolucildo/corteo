import { randomUUID } from 'node:crypto';
import { expect, type APIRequestContext, type Page } from '@playwright/test';
import { API, comAcesso, criarSessao, emailUnico } from '../api/auxiliar-autenticacao';
import { administradorCli, criarBarbeariaCli } from './auxiliar-barbearias';
import { entrarPelaTela, usarIpUnico } from './auxiliar-web';

// Cenário da agenda (spec 0014). Dados FICTÍCIOS; barbearia em São Paulo (sem horário de verão,
// -03:00), datas relativas a hoje e jornada das 09:00 às 18:00 todos os dias.
export const FUSO = 'America/Sao_Paulo';

/** Data local da barbearia daqui a `dias`. */
export function dia(dias: number): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: FUSO }).format(
    new Date(Date.now() + dias * 86_400_000),
  );
}

/** `2027-01-10` → `10/01/2027`. */
export function br(data: string): string {
  const [ano, mes, d] = data.split('-');
  return `${d}/${mes}/${ano}`;
}

export interface CenarioDaAgenda {
  email: string;
  codigo: string;
  cabecalhos: Record<string, string>;
  corte: string;
  barba: string;
  /** Executa corte e barba. */
  ana: { id: string; nome: string };
  /** Executa só o corte. */
  bia: { id: string; nome: string };
  cliente: { id: string; nome: string };
  nomes: { corte: string; barba: string };
}

export async function criarCenarioDaAgenda(
  request: APIRequestContext,
  rotulo: string,
): Promise<CenarioDaAgenda> {
  const tag = randomUUID().slice(0, 8);
  const { codigo } = await criarBarbeariaCli(`${rotulo} ${tag}`, FUSO);
  const { email, barbeariaId } = await administradorCli(request, codigo, `Admin ${tag}`);
  const { acesso } = await criarSessao(request, undefined, email);
  const cabecalhos = { ...comAcesso(acesso), 'X-Barbearia': barbeariaId };

  const criar = async (caminho: string, data: object): Promise<string> => {
    const r = await request.post(`${API}/v1/${caminho}`, { headers: cabecalhos, data });
    expect(r.status(), caminho).toBe(201);
    return ((await r.json()) as { id: string }).id;
  };
  const categoriaId = await criar('categorias-servico', { nome: `Cabelo ${tag}` });
  const nomes = { corte: `Corte ${tag}`, barba: `Barba ${tag}` };
  const servico = (nome: string) =>
    criar('servicos', {
      categoriaId,
      nome,
      precoCentavos: 4500,
      duracaoMinutos: 30,
      tempoAdicionalMinutos: 0,
    });
  const corte = await servico(nomes.corte);
  const barba = await servico(nomes.barba);

  const profissional = async (nome: string, servicoIds: string[]) => {
    const id = await criar('profissionais', { nomeExibicao: nome, servicoIds });
    for (let d = 0; d <= 6; d++) {
      const r = await request.patch(`${API}/v1/profissionais/${id}/jornada/${d}`, {
        headers: cabecalhos,
        data: { faixas: [{ inicio: '09:00', fim: '18:00' }] },
      });
      expect(r.status()).toBe(200);
    }
    return { id, nome };
  };
  const ana = await profissional(`Ana ${tag}`, [corte, barba]);
  const bia = await profissional(`Bia ${tag}`, [corte]);
  const nomeDoCliente = `Cliente ${tag}`;
  const cliente = {
    id: await criar('clientes', { nome: nomeDoCliente, email: emailUnico() }),
    nome: nomeDoCliente,
  };
  return { email, codigo, cabecalhos, corte, barba, ana, bia, cliente, nomes };
}

/** Agendamento criado pela API (preparação ou "outra sessão"). */
export async function agendar(
  request: APIRequestContext,
  c: CenarioDaAgenda,
  data: string,
  hora: string,
  extras: { profissionalId?: string; servicoIds?: string[]; observacoes?: string } = {},
): Promise<string> {
  const r = await request.post(`${API}/v1/agendamentos`, {
    headers: c.cabecalhos,
    data: {
      clienteId: c.cliente.id,
      profissionalId: c.ana.id,
      servicoIds: [c.corte],
      inicio: `${data}T${hora}:00-03:00`,
      ...extras,
    },
  });
  expect(r.status()).toBe(201);
  return ((await r.json()) as { id: string }).id;
}

export async function entrarNaAgenda(page: Page, c: CenarioDaAgenda, consulta = ''): Promise<void> {
  await usarIpUnico(page);
  await entrarPelaTela(page, c.email);
  await expect(page).toHaveURL(/\/area$/);
  await irPelaAgenda(page, consulta);
}

/** Pelo menu e, com consulta, pela URL (o carregamento completo renova o acesso). */
export async function irPelaAgenda(page: Page, consulta = ''): Promise<void> {
  if (consulta === '') await page.getByRole('link', { name: 'Agenda', exact: true }).click();
  else await page.goto(`/area/agenda?${consulta}`);
  await expect(page.getByRole('heading', { level: 1, name: 'Agenda' })).toBeVisible();
}

export function coluna(page: Page, nome: string) {
  return page.getByRole('region', { name: nome, exact: true });
}

export function dialogo(page: Page) {
  return page.getByRole('dialog');
}
