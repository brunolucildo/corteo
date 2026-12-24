import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  AGORA,
  BARBEARIA_A,
  BARBEARIA_B,
  capturarErro,
  criarCliente,
  criarConta,
  criarProfissional,
  criarServico,
  executarServico,
  jornadaCompleta,
  montar,
  pedido,
  prepararCenario,
  semearAgendamento,
  vincular,
  type Cenario,
  type Montagem,
} from '../../../../test/agendamentos-integracao.js';
import { subirAmbienteBanco, type AmbienteBanco } from '../../../../test/ambiente-banco.js';
import type { Papel } from '../../../shared/autenticacao/papel.js';
import type { FiltroDeHorarios } from '../application/consultar-horarios.js';
import {
  AgendamentoNaoEncontradoError,
  AgendamentoNaoPermitidoError,
  ConflitoDeHorarioError,
  RegraVioladaError,
} from '../domain/erros.js';

// Dados FICTÍCIOS. Consulta de horários e "qualquer profissional" (spec 0012) com PostgreSQL real.
/** `AGORA` é 2026-12-22 09:00 em São Paulo: `DIA` (terça) é daqui a 3 dias. */
const DIA = '2026-12-25';
const iso = (hora: string, dia = DIA) => `${dia}T${hora}:00-03:00`;

describe('agendamentos: disponibilidade e escolha do profissional (PostgreSQL real)', () => {
  let ambiente: AmbienteBanco;
  let m: Montagem;
  let c: Cenario;
  let serie = 0;

  beforeAll(async () => {
    ambiente = await subirAmbienteBanco();
    c = await prepararCenario(ambiente.poolAdmin);
    m = await montar(ambiente);
  }, 180_000);

  afterAll(async () => {
    await m?.fechar();
    await ambiente?.parar();
  });

  beforeEach(() => {
    m.relogio.definir(AGORA);
  });

  /** Serviço próprio do caso: só quem o executa entra em "qualquer". */
  function novoServico(
    dados: { duracao?: number; adicional?: number; intervalo?: number; ativo?: boolean } = {},
  ): Promise<string> {
    serie += 1;
    return criarServico(ambiente.poolAdmin, BARBEARIA_A, c.categoriaA, {
      nome: `Disponibilidade ${serie}`,
      ...dados,
    });
  }

  /** Jornada de 09:00 a 12:00 em todos os dias. */
  async function novoProfissional(servicos: string[], ativo = true): Promise<string> {
    const id = await criarProfissional(
      ambiente.poolAdmin,
      BARBEARIA_A,
      `Profissional ${randomUUID().slice(0, 8)}`,
      null,
      ativo,
    );
    await jornadaCompleta(ambiente.poolAdmin, BARBEARIA_A, id, 540, 720);
    for (const s of servicos) await executarServico(ambiente.poolAdmin, BARBEARIA_A, id, s);
    return id;
  }

  function ocupar(profissional: string, de: string, ate: string, status = 'agendado', dia = DIA) {
    return semearAgendamento(ambiente.poolAdmin, {
      barbearia: BARBEARIA_A,
      cliente: c.clienteA,
      profissional,
      inicio: new Date(iso(de, dia)),
      fim: new Date(iso(ate, dia)),
      status,
    });
  }

  function consultar(
    filtro: Partial<FiltroDeHorarios> & { servicoIds: string[] },
    papel: Papel = 'administrador',
    contaId = c.contaAdmin,
    barbeariaId = BARBEARIA_A,
  ) {
    return m.horarios.executar({
      barbeariaId,
      contaId,
      papel,
      filtro: { data: DIA, profissionalId: 'qualquer', ...filtro },
    });
  }

  const horas = async (...args: Parameters<typeof consultar>): Promise<string[]> =>
    (await consultar(...args)).inicios.map((i) => i.hora);

  function criar(
    servicoIds: string[],
    hora: string,
    extra: Parameters<typeof pedido>[0] = {},
    papel: Papel = 'administrador',
    contaId = c.contaAdmin,
  ) {
    return m.criar.executar({
      barbeariaId: BARBEARIA_A,
      contaId,
      papel,
      entrada: pedido({
        clienteId: papel === 'cliente' ? undefined : c.clienteA,
        profissionalId: 'qualquer',
        servicoIds,
        inicio: iso(hora),
        ...extra,
      }),
    });
  }

  async function contar(where: string, valores: unknown[]): Promise<number> {
    const r = await ambiente.poolAdmin.query<{ n: number }>(
      `select count(*)::int as n from ${where}`,
      valores,
    );
    return r.rows[0]?.n ?? -1;
  }

  describe('consulta', () => {
    it('intervalo do serviço, agendamento ocupado, borda e cancelado liberando', async () => {
      const servico = await novoServico({ intervalo: 30 });
      const prof = await novoProfissional([servico]);
      await ocupar(prof, '10:00', '10:30');
      await ocupar(prof, '11:00', '11:30', 'cancelado');
      expect(await horas({ servicoIds: [servico], profissionalId: prof })).toEqual([
        '09:00',
        '09:30',
        '10:30',
        '11:00',
        '11:30',
      ]);
    });

    it('com 15 e 60 vale 60, somando duração e o maior adicional', async () => {
      const curto = await novoServico({ intervalo: 15, duracao: 30, adicional: 15 });
      const longo = await novoServico({ intervalo: 60, duracao: 60, adicional: 5 });
      const prof = await novoProfissional([curto, longo]);
      // 30 + 60 + 15 = 105 minutos: só 09:00 e 10:00 cabem até 12:00.
      expect(await horas({ servicoIds: [curto, longo], profissionalId: prof })).toEqual([
        '09:00',
        '10:00',
      ]);
    });

    it('folga, ausência e bloqueio retiram o dia ou o trecho', async () => {
      const servico = await novoServico({ intervalo: 60 });
      const prof = await novoProfissional([servico]);
      await ambiente.poolAdmin.query(
        `insert into bloqueio (tenant_id, profissional_id, criado_em, data, inicio_minuto, fim_minuto, atualizado_em)
         values ($1, $2, now(), $3, 555, 600, now())`,
        [BARBEARIA_A, prof, DIA],
      );
      await ambiente.poolAdmin.query(
        `insert into folga (tenant_id, profissional_id, criado_em, data, atualizado_em)
         values ($1, $2, now(), '2026-12-26', now())`,
        [BARBEARIA_A, prof],
      );
      await ambiente.poolAdmin.query(
        `insert into ausencia (tenant_id, profissional_id, criado_em, tipo, data_inicio, data_fim, atualizado_em)
         values ($1, $2, now(), 'ferias', '2026-12-27', '2026-12-28', now())`,
        [BARBEARIA_A, prof],
      );
      const filtro = { servicoIds: [servico], profissionalId: prof };
      expect(await horas(filtro)).toEqual(['10:00', '11:00']);
      for (const data of ['2026-12-26', '2026-12-27']) {
        const dia = await consultar({ ...filtro, data });
        expect(dia.inicios).toEqual([]);
        expect(dia.proximoDiaDisponivel).toBe('2026-12-29');
      }
    });

    it('próximo dia: do cliente para em hoje+7; sem achado é null', async () => {
      const servico = await novoServico({ intervalo: 60 });
      const prof = await novoProfissional([servico]);
      await ambiente.poolAdmin.query(
        `insert into ausencia (tenant_id, profissional_id, criado_em, tipo, data_inicio, data_fim, atualizado_em)
         values ($1, $2, now(), 'ferias', $3, '2026-12-29', now())`,
        [BARBEARIA_A, prof, DIA],
      );
      const filtro = { servicoIds: [servico], profissionalId: prof };
      const doCliente = await consultar(filtro, 'cliente', c.contaClienteA);
      expect(doCliente).toMatchObject({ inicios: [], proximoDiaDisponivel: null });
      expect((await consultar(filtro)).proximoDiaDisponivel).toBe('2026-12-30');
    });

    it('cliente: hoje só a partir de 1 hora; além de 7 dias é 422; no passado é 422 para todos', async () => {
      const servico = await novoServico({ intervalo: 30 });
      const prof = await novoProfissional([servico]);
      // 09:00 local: 09:00 já passou e 09:30 está a 30 minutos.
      const hoje = { servicoIds: [servico], profissionalId: prof, data: '2026-12-22' };
      expect((await horas(hoje, 'cliente', c.contaClienteA))[0]).toBe('10:00');
      expect((await horas(hoje))[0]).toBe('09:30');
      const longe = { servicoIds: [servico], profissionalId: prof, data: '2026-12-30' };
      for (const filtro of [longe, { ...longe, data: '2026-12-21' }]) {
        const erro = await capturarErro(consultar(filtro, 'cliente', c.contaClienteA));
        expect(erro).toBeInstanceOf(RegraVioladaError);
      }
      // No dia hoje+7, só até o limite por instante (09:00).
      const limite = { ...longe, data: '2026-12-29' };
      expect(await horas(limite, 'cliente', c.contaClienteA)).toEqual(['09:00']);
    });

    it('"qualquer": união só de ativos que executam tudo; inativos e outra barbearia são 422', async () => {
      const servico = await novoServico({ intervalo: 60 });
      const outro = await novoServico({ intervalo: 60 });
      const a = await novoProfissional([servico, outro]);
      const b = await novoProfissional([servico, outro]);
      await novoProfissional([servico]);
      const inativo = await novoProfissional([servico, outro], false);
      await ocupar(a, '09:00', '12:00');
      await ocupar(b, '09:00', '10:00');
      await ocupar(b, '11:00', '12:00');
      expect(await horas({ servicoIds: [servico, outro] })).toEqual(['10:00']);
      for (const filtro of [
        { servicoIds: [servico], profissionalId: inativo },
        { servicoIds: [servico], profissionalId: c.profissionalB },
        { servicoIds: [await novoServico({ ativo: false })] },
        { servicoIds: [c.corteB] },
      ]) {
        expect(await capturarErro(consultar(filtro))).toBeInstanceOf(RegraVioladaError);
      }
    });

    it('sem data: hoje no fuso da barbearia, mesmo com o UTC já no dia seguinte', async () => {
      const servico = await novoServico({ intervalo: 30 });
      const prof = await novoProfissional([servico]);
      // 2026-12-23 01:00 UTC ainda é dia 22 em São Paulo.
      m.relogio.definir(new Date('2026-12-23T01:00:00.000Z'));
      const sem = await consultar({ servicoIds: [servico], profissionalId: prof, data: undefined });
      expect(sem.data).toBe('2026-12-22');
      expect(sem.proximoDiaDisponivel).toBe('2026-12-23');
    });

    it('422 diz o campo da recusa, inclusive cliente sem cadastro ativo', async () => {
      const servico = await novoServico({ intervalo: 30 });
      const prof = await novoProfissional([servico]);
      const inativo = await novoProfissional([servico], false);
      const desativado = await novoServico({ ativo: false });
      const conta = await criarConta(ambiente.poolAdmin, 'Sem cadastro');
      await vincular(ambiente.poolAdmin, BARBEARIA_A, conta, 'cliente');
      const filtro = { servicoIds: [servico], profissionalId: prof };
      const campos = async (promessa: Promise<unknown>): Promise<string[]> => {
        const erro = await capturarErro(promessa);
        expect(erro).toBeInstanceOf(RegraVioladaError);
        return (erro as RegraVioladaError).erros.map((e) => e.campo);
      };
      expect(await campos(consultar(filtro, 'cliente', conta))).toEqual(['clienteId']);
      expect(await campos(consultar({ ...filtro, profissionalId: inativo }))).toEqual([
        'profissionalId',
      ]);
      expect(await campos(consultar({ ...filtro, servicoIds: [desativado] }))).toEqual([
        'servicoIds',
      ]);
    });

    it('desconsiderar: administrador e dono veem 10:15; não dono e barbeiro 403; inexistente 404', async () => {
      const servico = await novoServico({ intervalo: 15 });
      const prof = await novoProfissional([servico]);
      const id = await ocupar(prof, '10:00', '10:30');
      const filtro = { servicoIds: [servico], profissionalId: prof };
      const com = { ...filtro, desconsiderarAgendamentoId: id };
      expect(await horas(filtro)).not.toContain('10:15');
      expect(await horas(com)).toContain('10:15');
      expect(await horas(com, 'cliente', c.contaClienteA)).toContain('10:15');

      const conta = await criarConta(ambiente.poolAdmin, 'Outro cliente');
      await vincular(ambiente.poolAdmin, BARBEARIA_A, conta, 'cliente');
      await criarCliente(ambiente.poolAdmin, BARBEARIA_A, 'Outro', conta);
      expect(await capturarErro(consultar(com, 'cliente', conta))).toBeInstanceOf(
        AgendamentoNaoPermitidoError,
      );
      expect(await capturarErro(consultar(com, 'barbeiro', c.contaBarbeiroA))).toBeInstanceOf(
        AgendamentoNaoPermitidoError,
      );
      const daB = consultar(
        { ...com, servicoIds: [c.corteB], profissionalId: c.profissionalB },
        'administrador',
        c.contaAdminB,
        BARBEARIA_B,
      );
      expect(await capturarErro(daB)).toBeInstanceOf(AgendamentoNaoEncontradoError);
    });
  });

  describe('criação com "qualquer profissional"', () => {
    it('menos atendimentos no dia; empate pelo cadastro; cancelado e outro dia não contam', async () => {
      const servico = await novoServico();
      const a = await novoProfissional([servico]);
      const b = await novoProfissional([servico]);
      await ocupar(a, '09:00', '09:30', 'cancelado');
      await ocupar(a, '09:00', '09:30', 'agendado', '2026-12-26');
      expect((await criar([servico], '10:00')).profissional.id).toBe(a);
      // `a` tem 1 no dia; `b`, nenhum.
      expect((await criar([servico], '11:00')).profissional.id).toBe(b);
    });

    it('corrida real: duas criações levam os dois profissionais; a terceira é 409', async () => {
      const servico = await novoServico();
      const a = await novoProfissional([servico]);
      const b = await novoProfissional([servico]);
      const dois = await Promise.all([criar([servico], '10:00'), criar([servico], '10:00')]);
      expect(dois.map((d) => d.profissional.id).sort()).toEqual([a, b].sort());
      expect(await capturarErro(criar([servico], '10:00'))).toBeInstanceOf(ConflitoDeHorarioError);
      expect(await contar('agendamento where profissional_id in ($1, $2)', [a, b])).toBe(2);
    });

    it('recusas: ninguém executa e fora do horário são 422', async () => {
      const semNinguem = await novoServico();
      expect(await capturarErro(criar([semNinguem], '10:00'))).toBeInstanceOf(RegraVioladaError);
      const servico = await novoServico();
      await novoProfissional([servico]);
      expect(await capturarErro(criar([servico], '20:00'))).toBeInstanceOf(RegraVioladaError);
    });

    it('repetição, em sequência e simultânea, é um registro e um evento', async () => {
      const servico = await novoServico();
      await novoProfissional([servico]);
      await novoProfissional([servico]);
      const chave = `qualquer-${randomUUID()}`;
      const antes = m.publicador.eventos.length;
      const [um, dois] = await Promise.all([
        criar([servico], '10:00', { chave }),
        criar([servico], '10:00', { chave }),
      ]);
      expect(dois.id).toBe(um.id);
      m.relogio.definir(new Date('2027-02-01T00:00:00Z'));
      expect((await criar([servico], '10:00', { chave })).id).toBe(um.id);
      expect(m.publicador.eventos.length - antes).toBe(1);
      expect(await contar('agendamento where chave_idempotencia = $1', [chave])).toBe(1);
    });

    it('cliente: fora da janela é 422, também com profissional escolhido; administrador passa', async () => {
      const servico = await novoServico();
      const prof = await novoProfissional([servico]);
      for (const extra of [
        { inicio: iso('09:30', '2026-12-22') },
        { inicio: iso('10:00', '2026-12-30') },
      ]) {
        for (const profissionalId of ['qualquer', prof]) {
          const erro = await capturarErro(
            criar([servico], '10:00', { ...extra, profissionalId }, 'cliente', c.contaClienteA),
          );
          expect(erro).toBeInstanceOf(RegraVioladaError);
        }
        await expect(criar([servico], '10:00', extra)).resolves.toBeDefined();
      }
    });
  });
});
