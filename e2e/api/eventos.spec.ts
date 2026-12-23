import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext, type APIResponse } from '@playwright/test';
import {
  criarClienteApi,
  type ArmazenamentoRenovacao,
  type EstadoAoVivo,
  type EventoTempoReal,
} from '../../packages/cliente-api/src/index';
import { administradorCli, criarBarbeariaCli } from '../web/auxiliar-barbearias';
import { API, comAcesso, criarSessao, ipUnico, SENHA } from './auxiliar-autenticacao';

// Tempo real pela API (spec 0013). O `request` do Playwright não lê o fluxo: quem acompanha é o cliente de
// `packages/cliente-api` em modo `corpo`, o mesmo do app. Dados FICTÍCIOS; datas relativas a hoje.

const DIA = new Intl.DateTimeFormat('en-CA', { timeZone: 'UTC' }).format(
  new Date(Date.now() + 2 * 86_400_000),
);

interface Barbearia {
  codigo: string;
  email: string;
  cabecalhos: Record<string, string>;
  id: string;
}

async function criarBarbearia(request: APIRequestContext, rotulo: string): Promise<Barbearia> {
  const { codigo } = await criarBarbeariaCli(rotulo);
  const { email, barbeariaId } = await administradorCli(request, codigo, `Admin ${rotulo}`);
  const { acesso } = await criarSessao(request, undefined, email);
  return {
    codigo,
    email,
    id: barbeariaId,
    cabecalhos: { ...comAcesso(acesso), 'X-Barbearia': barbeariaId },
  };
}

async function criado(resposta: APIResponse): Promise<{ id: string }> {
  expect([200, 201]).toContain(resposta.status());
  return (await resposta.json()) as { id: string };
}

/** Serviço e profissional com jornada o dia todo. */
async function preparar(request: APIRequestContext, b: Barbearia) {
  const tag = randomUUID().slice(0, 8);
  const headers = b.cabecalhos;
  const categoria = await criado(
    await request.post(`${API}/v1/categorias-servico`, {
      headers,
      data: { nome: `Cabelo ${tag}` },
    }),
  );
  const servico = await criado(
    await request.post(`${API}/v1/servicos`, {
      headers,
      data: {
        categoriaId: categoria.id,
        nome: `Corte ${tag}`,
        precoCentavos: 4500,
        duracaoMinutos: 30,
        tempoAdicionalMinutos: 0,
      },
    }),
  );
  const profissional = await criado(
    await request.post(`${API}/v1/profissionais`, {
      headers,
      data: { nomeExibicao: `Ana ${tag}`, servicoIds: [servico.id] },
    }),
  );
  const cliente = await criado(
    await request.post(`${API}/v1/clientes`, { headers, data: { nome: `Cliente ${tag}` } }),
  );
  return { servicoId: servico.id, profissionalId: profissional.id, clienteId: cliente.id };
}

/** Um "aparelho": entra com a conta e acompanha a barbearia. */
async function acompanhar(email: string, barbeariaId: string) {
  let guardado: string | null = null;
  const armazenamento: ArmazenamentoRenovacao = {
    ler: async () => guardado,
    gravar: async (token) => void (guardado = token),
    apagar: async () => void (guardado = null),
  };
  const cliente = criarClienteApi(API, {
    modo: 'corpo',
    armazenamento,
    cabecalhos: { 'X-Forwarded-For': ipUnico() },
  });
  expect((await cliente.entrar(email, SENHA)).ok).toBe(true);
  const eventos: EventoTempoReal[] = [];
  const estados: EstadoAoVivo[] = [];
  const fechar = cliente.acompanharEventos(barbeariaId, {
    aoEvento: (evento) => eventos.push(evento),
    aoEstado: (estado) => estados.push(estado),
  });
  await expect.poll(() => estados.at(-1)).toBe('ao_vivo');
  const tipos = () => eventos.map((e) => e.tipo);
  return { eventos, estados, tipos, fechar };
}

test.describe('tempo real pela API', () => {
  test('uma sessão cria e a outra recebe; repetição não gera evento; A e B isoladas', async ({
    request,
  }) => {
    const a = await criarBarbearia(request, 'Tempo Real A');
    const b = await criarBarbearia(request, 'Tempo Real B');
    const cenario = await preparar(request, a);
    const emA = await acompanhar(a.email, a.id);
    const emB = await acompanhar(b.email, b.id);
    try {
      const pedido = {
        headers: { ...a.cabecalhos, 'Idempotency-Key': randomUUID() },
        data: {
          clienteId: cenario.clienteId,
          profissionalId: cenario.profissionalId,
          servicoIds: [cenario.servicoId],
          inicio: `${DIA}T12:00:00.000Z`,
        },
      };
      // A jornada é criada depois de abrir o fluxo: a própria mudança avisa (qualquer data).
      for (let dia = 0; dia <= 6; dia++) {
        const jornada = await request.patch(
          `${API}/v1/profissionais/${cenario.profissionalId}/jornada/${dia}`,
          { headers: a.cabecalhos, data: { faixas: [{ inicio: '00:00', fim: '23:59' }] } },
        );
        expect(jornada.status()).toBe(200);
      }
      await expect.poll(() => emA.eventos.length).toBe(8);
      expect(emA.eventos[1]).toMatchObject({
        tipo: 'disponibilidade.alterada',
        profissionalId: cenario.profissionalId,
        dataInicio: null,
        dataFim: null,
      });

      const agendamento = await criado(await request.post(`${API}/v1/agendamentos`, pedido));
      await expect.poll(() => emA.eventos.length).toBe(10);
      expect(emA.eventos.slice(8)).toEqual([
        {
          id: expect.any(String),
          instante: expect.any(String),
          tipo: 'agendamento.criado',
          agendamentoId: agendamento.id,
          profissionalId: cenario.profissionalId,
          dataInicio: DIA,
          dataFim: DIA,
        },
        {
          id: expect.any(String),
          instante: expect.any(String),
          tipo: 'disponibilidade.alterada',
          profissionalId: cenario.profissionalId,
          dataInicio: DIA,
          dataFim: DIA,
        },
      ]);

      // Repetição idempotente: nada novo. O cancelamento seguinte marca o fim da espera.
      await criado(await request.post(`${API}/v1/agendamentos`, pedido));
      const cancelado = await request.post(`${API}/v1/agendamentos/${agendamento.id}/cancelar`, {
        headers: a.cabecalhos,
        data: { motivo: 'Motivo fictício' },
      });
      expect(cancelado.status()).toBe(200);
      await expect.poll(() => emA.eventos.length).toBe(12);
      expect(emA.tipos().slice(10)).toEqual(['agendamento.cancelado', 'disponibilidade.alterada']);
      expect(JSON.stringify(emA.eventos)).not.toContain(cenario.clienteId);

      expect(emB.tipos()).toEqual(['conexao.aberta']);
    } finally {
      emA.fechar();
      emB.fechar();
    }
  });

  test('sem sessão, sem barbearia ou de outra barbearia não há fluxo', async ({ request }) => {
    const a = await criarBarbearia(request, 'Tempo Real C');
    const b = await criarBarbearia(request, 'Tempo Real D');
    const { acesso } = await criarSessao(request, undefined, a.email);

    const semSessao = await request.get(`${API}/v1/eventos`, { headers: { 'X-Barbearia': a.id } });
    expect(semSessao.status()).toBe(401);
    const semBarbearia = await request.get(`${API}/v1/eventos`, { headers: comAcesso(acesso) });
    expect(semBarbearia.status()).toBe(400);
    const alheia = await request.get(`${API}/v1/eventos`, {
      headers: { ...comAcesso(acesso), 'X-Barbearia': b.id },
    });
    expect(alheia.status()).toBe(403);
  });
});
