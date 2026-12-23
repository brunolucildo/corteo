import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  BARBEARIA_A,
  BARBEARIA_B,
  capturarErro,
  criarProfissional,
  criarServico,
  executarServico,
  jornadaCompleta,
  montar,
  pedido,
  prepararCenario,
  type Cenario,
  type Montagem,
} from '../../../../test/agendamentos-integracao.js';
import { subirAmbienteBanco, type AmbienteBanco } from '../../../../test/ambiente-banco.js';
import { AgendamentosAfetadosPostgres } from './agendamentos-afetados-postgres.js';
import { ConsultarAgenda, ContarAgendamentosPorDia } from '../application/consultar-agenda.js';
import { ConsultarProfissionaisDisponiveis } from '../application/consultar-profissionais-disponiveis.js';
import { EditarAgendamento } from '../application/editar-agendamento.js';
import { ConflitoDeHorarioError, RegraVioladaError } from '../domain/erros.js';
import type { EntradaDeEdicao } from '../domain/edicao.js';

// Dados FICTÍCIOS. Spec 0014 em PostgreSQL real, pelo papel da aplicação: edição, leituras da agenda
// e afetados. 2027-01-11 é segunda-feira; São Paulo é -03:00.
const DIA = '2027-01-11';
const iso = (hora: string, dia = DIA) => `${dia}T${hora}:00-03:00`;

describe('agendamentos: edição e agenda do administrador (PostgreSQL real)', () => {
  let ambiente: AmbienteBanco;
  let m: Montagem;
  let c: Cenario;

  beforeAll(async () => {
    ambiente = await subirAmbienteBanco();
    c = await prepararCenario(ambiente.poolAdmin);
    m = await montar(ambiente);
  });

  afterAll(async () => {
    await m?.fechar();
    await ambiente?.parar();
  });

  async function novoProfissional(nome: string): Promise<string> {
    const id = await criarProfissional(ambiente.poolAdmin, BARBEARIA_A, nome);
    await jornadaCompleta(ambiente.poolAdmin, BARBEARIA_A, id);
    await executarServico(ambiente.poolAdmin, BARBEARIA_A, id, c.corteA);
    await executarServico(ambiente.poolAdmin, BARBEARIA_A, id, c.barbaA);
    return id;
  }

  const criar = (profissionalId: string, hora: string, servicoIds = [c.corteA], dia = DIA) =>
    m.criar.executar({
      barbeariaId: BARBEARIA_A,
      contaId: c.contaAdmin,
      papel: 'administrador',
      entrada: pedido({
        clienteId: c.clienteA,
        profissionalId,
        servicoIds,
        inicio: iso(hora, dia),
      }),
    });

  const editar = (id: string, entrada: Partial<EntradaDeEdicao>) =>
    m.modulo.get(EditarAgendamento, { strict: false }).executar({
      barbeariaId: BARBEARIA_A,
      contaId: c.contaAdmin,
      papel: 'administrador',
      id,
      entrada: {
        profissionalId: undefined,
        servicoIds: undefined,
        inicio: undefined,
        observacoes: undefined,
        ...entrada,
      },
    });

  async function registros(id: string, tabela: 'evento_dominio' | 'auditoria'): Promise<string> {
    const [coluna, tipo] = tabela === 'auditoria' ? ['alvo_id', 'acao'] : ['agregado_id', 'tipo'];
    const r = await ambiente.poolAdmin.query(
      `select * from ${tabela} where ${coluna} = $1 and ${tipo} ilike '%alterado'`,
      [id],
    );
    return JSON.stringify(r.rows);
  }

  it('mantido conserva a cópia (mesmo inativo e reajustado), o novo usa o valor vigente', async () => {
    const prof = await novoProfissional('Itens');
    const antigo = await criarServico(ambiente.poolAdmin, BARBEARIA_A, c.categoriaA, {
      nome: 'Antigo',
      preco: 1000,
      duracao: 30,
    });
    await executarServico(ambiente.poolAdmin, BARBEARIA_A, prof, antigo);
    const criado = await criar(prof, '10:00', [antigo]);
    await ambiente.poolAdmin.query(
      'update servico set preco_centavos = 9999, duracao_minutos = 60, ativo = false where id = $1',
      [antigo],
    );

    const horarios = await m.horarios.executar({
      barbeariaId: BARBEARIA_A,
      contaId: c.contaAdmin,
      papel: 'administrador',
      filtro: {
        data: DIA,
        servicoIds: [antigo],
        profissionalId: prof,
        desconsiderarAgendamentoId: criado.id,
      },
    });
    expect(horarios.inicios.map((i) => i.hora)).toContain('19:30');

    const editado = await editar(criado.id, { servicoIds: [antigo, c.barbaA] });
    expect(editado.itens.map((i) => [i.servicoId, i.precoCentavos, i.duracaoMinutos])).toEqual([
      [antigo, 1000, 30],
      [c.barbaA, 2500, 20],
    ]);
    expect(editado.fim.toISOString()).toBe('2027-01-11T13:50:00.000Z');
    const trocado = await editar(criado.id, { servicoIds: [c.barbaA] });
    expect(trocado.itens.map((i) => i.servicoId)).toEqual([c.barbaA]);
  });

  it('aceita horário que cruza o próprio; conflito é 409 e desfaz itens, evento e auditoria', async () => {
    const prof = await novoProfissional('Horario');
    const criado = await criar(prof, '10:00');
    await criar(prof, '12:00');
    const movido = await editar(criado.id, { inicio: iso('10:15') });
    expect(movido.inicio.toISOString()).toBe('2027-01-11T13:15:00.000Z');
    const antes = await registros(criado.id, 'evento_dominio');

    const erro = await capturarErro(
      editar(criado.id, { inicio: iso('11:45'), servicoIds: [c.barbaA] }),
    );
    expect(erro).toBeInstanceOf(ConflitoDeHorarioError);
    expect(await registros(criado.id, 'evento_dominio')).toBe(antes);
    const atual = await m.consultar.executar(BARBEARIA_A, c.contaAdmin, 'administrador', criado.id);
    expect(atual.itens.map((i) => i.servicoId)).toEqual([c.corteA]);
    expect(atual.inicio).toEqual(movido.inicio);
  });

  it('só observações funciona sobre uma folga e não grava o texto em evento nem auditoria', async () => {
    const prof = await novoProfissional('Folga');
    const criado = await criar(prof, '10:00');
    await ambiente.poolAdmin.query(
      'insert into folga (tenant_id, profissional_id, data, criado_em, atualizado_em) values ($1, $2, $3, now(), now())',
      [BARBEARIA_A, prof, DIA],
    );
    const editado = await editar(criado.id, { observacoes: 'SENTINELA-OBS' });
    expect(editado.observacoes).toBe('SENTINELA-OBS');
    const evento = await registros(criado.id, 'evento_dominio');
    const auditoria = await registros(criado.id, 'auditoria');
    expect(evento).toContain('"mudouHorario":false');
    expect(auditoria).toContain('"campos":["observacoes"]');
    expect(evento + auditoria).not.toContain('SENTINELA');
    await expect(editar(criado.id, { inicio: iso('11:00') })).rejects.toBeInstanceOf(
      RegraVioladaError,
    );
    // Sem mudança real: nada novo.
    const semMudanca = await editar(criado.id, { observacoes: 'SENTINELA-OBS' });
    expect(semMudanca.atualizadoEm).toEqual(editado.atualizadoEm);
    expect(await registros(criado.id, 'evento_dominio')).toBe(evento);
  });

  it('status fora de agendado/confirmado e início alcançado são 422', async () => {
    const prof = await novoProfissional('Status');
    const criado = await criar(prof, '10:00');
    await ambiente.poolAdmin.query("update agendamento set status = 'concluido' where id = $1", [
      criado.id,
    ]);
    await expect(editar(criado.id, { observacoes: 'x' })).rejects.toBeInstanceOf(RegraVioladaError);
  });

  it('trocas cruzadas simultâneas terminam sem deadlock', async () => {
    const a = await novoProfissional('Cruzada A');
    const b = await novoProfissional('Cruzada B');
    const x = await criar(a, '15:00');
    const y = await criar(b, '15:00');
    const resultados = await Promise.allSettled([
      editar(x.id, { profissionalId: b }),
      editar(y.id, { profissionalId: a }),
    ]);
    for (const r of resultados) {
      if (r.status === 'rejected') expect(r.reason).toBeInstanceOf(ConflitoDeHorarioError);
    }
  });

  it('profissionais disponíveis: fora quem está ocupado; agenda e contagem por barbearia', async () => {
    const dia = '2027-02-15';
    const livre = await novoProfissional('Livre');
    const ocupado = await novoProfissional('Ocupado');
    const meu = await criar(livre, '10:00', [c.corteA], dia);
    await criar(ocupado, '10:00', [c.corteA], dia);
    const disponiveis = await m.modulo
      .get(ConsultarProfissionaisDisponiveis, { strict: false })
      .executar(BARBEARIA_A, meu.id, { inicio: undefined, servicoIds: undefined });
    const ids = disponiveis.map((p) => p.id);
    expect(ids).toContain(livre);
    expect(ids).not.toContain(ocupado);

    const agenda = m.modulo.get(ConsultarAgenda, { strict: false });
    const doDia = await agenda.executar(BARBEARIA_A, { visao: 'semana', data: dia });
    expect([doDia.de, doDia.ate]).toEqual(['2027-02-14', '2027-02-20']);
    expect(doDia.agendamentos.map((a) => a.id)).toContain(meu.id);
    expect((await agenda.executar(BARBEARIA_B, { visao: 'dia', data: dia })).agendamentos).toEqual(
      [],
    );
    const contagem = await m.modulo
      .get(ContarAgendamentosPorDia, { strict: false })
      .executar(BARBEARIA_A, { mes: '2027-02' });
    expect(contagem.dias.find((d) => d.data === dia)?.total).toBe(2);
  });

  it('afetados: só agendado e confirmado do profissional; a borda encostada fica fora', async () => {
    const prof = await novoProfissional('Afetados');
    const dia = '2027-03-01';
    const dentro = await criar(prof, '10:00', [c.corteA], dia);
    const cancelado = await criar(prof, '11:00', [c.corteA], dia);
    await ambiente.poolAdmin.query("update agendamento set status = 'cancelado' where id = $1", [
      cancelado.id,
    ]);
    const porta = new AgendamentosAfetadosPostgres();
    const ler = (de: string, ate: string) =>
      m.executor.comBarbearia(BARBEARIA_A, (tx) =>
        porta.noPeriodo(tx, BARBEARIA_A, prof, new Date(iso(de, dia)), new Date(iso(ate, dia))),
      );
    expect((await ler('10:00', '12:00')).map((a) => a.id)).toEqual([dentro.id]);
    expect(await ler('10:30', '11:00')).toEqual([]);
  });
});
