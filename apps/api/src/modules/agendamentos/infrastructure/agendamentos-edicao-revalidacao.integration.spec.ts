import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import {
  AGORA,
  BARBEARIA_A,
  BARBEARIA_B,
  capturarErro,
  criarProfissional,
  criarServico,
  executarServico,
  jornadaCompleta,
  esperarBloqueio,
  montar,
  pedido,
  prepararCenario,
  type Cenario,
  type Montagem,
} from '../../../../test/agendamentos-integracao.js';
import { subirAmbienteBanco, type AmbienteBanco } from '../../../../test/ambiente-banco.js';
import { ConsultarHorarios } from '../application/consultar-horarios.js';
import { EditarAgendamento } from '../application/editar-agendamento.js';
import {
  AgendamentoNaoEncontradoError,
  AgendamentoNaoPermitidoError,
  ConflitoDeHorarioError,
  ProfissionalIndisponivelError,
  RegraVioladaError,
} from '../domain/erros.js';
import type { EntradaDeEdicao } from '../domain/edicao.js';

// Dados FICTÍCIOS. Spec 0014 (revalidação, travas, isolamento e cobertura dos horários) em
// PostgreSQL real, pelo papel da aplicação. 2027-01-11 é segunda-feira; São Paulo é -03:00.
const DIA = '2027-01-11';
const iso = (hora: string, dia = DIA) => `${dia}T${hora}:00-03:00`;

type Erro = RegraVioladaError | ProfissionalIndisponivelError;

describe('agendamentos: revalidação da edição, travas e isolamento (PostgreSQL real)', () => {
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

  afterEach(() => {
    m.relogio.definir(AGORA);
  });

  /** Profissional com jornada configurável e os dois serviços executados. */
  async function profissional(nome: string, inicio = 480, fim = 1200): Promise<string> {
    const id = await criarProfissional(ambiente.poolAdmin, BARBEARIA_A, nome);
    await jornadaCompleta(ambiente.poolAdmin, BARBEARIA_A, id, inicio, fim);
    await executarServico(ambiente.poolAdmin, BARBEARIA_A, id, c.corteA);
    await executarServico(ambiente.poolAdmin, BARBEARIA_A, id, c.barbaA);
    return id;
  }

  const criar = (profissionalId: string, hora: string, servicoIds = [c.corteA]) =>
    m.criar.executar({
      barbeariaId: BARBEARIA_A,
      contaId: c.contaAdmin,
      papel: 'administrador',
      entrada: pedido({ clienteId: c.clienteA, profissionalId, servicoIds, inicio: iso(hora) }),
    });

  const editar = (id: string, entrada: Partial<EntradaDeEdicao>, barbearia = BARBEARIA_A) =>
    m.modulo.get(EditarAgendamento, { strict: false }).executar({
      barbeariaId: barbearia,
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

  /** Campos apontados pelo erro (ex.: `['servicoIds']`). */
  function campos(erro: unknown): string[] {
    return erro instanceof RegraVioladaError ? erro.erros.map((e) => e.campo) : [];
  }

  async function contar(tabela: 'evento_dominio' | 'auditoria', id: string): Promise<number> {
    const coluna = tabela === 'auditoria' ? 'alvo_id' : 'agregado_id';
    const r = await ambiente.poolAdmin.query<{ n: string }>(
      `select count(*)::text as n from ${tabela} where ${coluna} = $1`,
      [id],
    );
    return Number(r.rows[0]?.n ?? 0);
  }

  describe('revalidação pela API', () => {
    it('serviço novo inativo é recusado (422) e nada muda', async () => {
      const prof = await profissional('Inativo novo');
      const inativo = await criarServico(ambiente.poolAdmin, BARBEARIA_A, c.categoriaA, {
        nome: 'Inativo',
        preco: 1000,
        duracao: 15,
      });
      await executarServico(ambiente.poolAdmin, BARBEARIA_A, prof, inativo);
      await ambiente.poolAdmin.query('update servico set ativo = false where id = $1', [inativo]);
      const criado = await criar(prof, '10:00');
      const erro = (await capturarErro(
        editar(criado.id, { servicoIds: [c.corteA, inativo] }),
      )) as Erro;
      expect(erro).toBeInstanceOf(RegraVioladaError);
      expect(campos(erro)).toContain('servicoIds');
      const atual = await m.consultar.executar(
        BARBEARIA_A,
        c.contaAdmin,
        'administrador',
        criado.id,
      );
      expect(atual.itens.map((i) => i.servicoId)).toEqual([c.corteA]);
    });

    it('serviço novo que o profissional não executa é 422 no campo servicoIds', async () => {
      const prof = await criarProfissional(ambiente.poolAdmin, BARBEARIA_A, 'Sem barba');
      await jornadaCompleta(ambiente.poolAdmin, BARBEARIA_A, prof);
      await executarServico(ambiente.poolAdmin, BARBEARIA_A, prof, c.corteA);
      const criado = await criar(prof, '10:00');
      const erro = await capturarErro(editar(criado.id, { servicoIds: [c.corteA, c.barbaA] }));
      expect(erro).toBeInstanceOf(ProfissionalIndisponivelError);
      expect(campos(erro)).toEqual(['servicoIds']);
    });

    it('profissional novo inativo é 422 no campo profissionalId', async () => {
      const atual = await profissional('Origem inativo');
      const novo = await profissional('Novo inativo');
      await ambiente.poolAdmin.query('update profissional set ativo = false where id = $1', [novo]);
      const criado = await criar(atual, '10:00');
      const erro = await capturarErro(editar(criado.id, { profissionalId: novo }));
      expect(erro).toBeInstanceOf(ProfissionalIndisponivelError);
      expect(campos(erro)).toEqual(['profissionalId']);
    });

    it('profissional novo de folga no dia é recusado pela jornada/exceções', async () => {
      const atual = await profissional('Origem folga');
      const novo = await profissional('Novo de folga');
      await ambiente.poolAdmin.query(
        'insert into folga (tenant_id, profissional_id, data, criado_em, atualizado_em) values ($1, $2, $3, now(), now())',
        [BARBEARIA_A, novo, DIA],
      );
      const criado = await criar(atual, '10:00');
      const erro = await capturarErro(editar(criado.id, { profissionalId: novo }));
      expect(erro).toBeInstanceOf(ProfissionalIndisponivelError);
      expect(campos(erro)).toEqual(['inicio']);
    });

    it('profissional novo que não executa um item mantido é recusado', async () => {
      const atual = await profissional('Origem mantido');
      const novo = await criarProfissional(ambiente.poolAdmin, BARBEARIA_A, 'Só corte');
      await jornadaCompleta(ambiente.poolAdmin, BARBEARIA_A, novo);
      await executarServico(ambiente.poolAdmin, BARBEARIA_A, novo, c.corteA);
      const criado = await criar(atual, '10:00', [c.corteA, c.barbaA]);
      const erro = await capturarErro(editar(criado.id, { profissionalId: novo }));
      expect(erro).toBeInstanceOf(ProfissionalIndisponivelError);
      expect(campos(erro)).toEqual(['profissionalId']);
    });

    it('fim maior que estoura o fim da jornada é 422', async () => {
      const prof = await profissional('Fim estoura', 540, 1080);
      const criado = await criar(prof, '17:30');
      const erro = await capturarErro(editar(criado.id, { servicoIds: [c.corteA, c.barbaA] }));
      expect(erro).toBeInstanceOf(ProfissionalIndisponivelError);
      expect(campos(erro)).toEqual(['inicio']);
    });

    it('fim maior que cruza o intervalo de almoço é 422', async () => {
      const prof = await criarProfissional(ambiente.poolAdmin, BARBEARIA_A, 'Intervalo');
      // 08:00–12:00 e 13:00–20:00: o intervalo 12:00–13:00 não atende.
      await ambiente.poolAdmin.query(
        `insert into jornada_faixa (tenant_id, profissional_id, criado_em, dia_semana, inicio_minuto, fim_minuto)
         select $1, $2, now(), d, f.i, f.f from generate_series(0, 6) d,
           (values (480, 720), (780, 1200)) as f(i, f)`,
        [BARBEARIA_A, prof],
      );
      await executarServico(ambiente.poolAdmin, BARBEARIA_A, prof, c.corteA);
      await executarServico(ambiente.poolAdmin, BARBEARIA_A, prof, c.barbaA);
      const criado = await criar(prof, '11:30');
      const erro = await capturarErro(editar(criado.id, { servicoIds: [c.corteA, c.barbaA] }));
      expect(erro).toBeInstanceOf(ProfissionalIndisponivelError);
      expect(campos(erro)).toEqual(['inicio']);
    });

    it('fim menor fora da jornada é aceito (mesmo início e profissional)', async () => {
      const prof = await profissional('Fim menor');
      const criado = await criar(prof, '08:00', [c.corteA, c.barbaA]);
      // A jornada passa a começar às 09:00: o início 08:00 fica fora dela.
      await ambiente.poolAdmin.query(
        'update jornada_faixa set inicio_minuto = 540 where profissional_id = $1',
        [prof],
      );
      const editado = await editar(criado.id, { servicoIds: [c.corteA] });
      expect(editado.itens.map((i) => i.servicoId)).toEqual([c.corteA]);
      expect(editado.fim.toISOString()).toBe('2027-01-11T11:30:00.000Z');
    });
  });

  describe('estados e trava', () => {
    it('agendamento confirmado é editável: muda observações e horário, mantém o status', async () => {
      const prof = await profissional('Confirmado editavel');
      const criado = await criar(prof, '10:00');
      await ambiente.poolAdmin.query("update agendamento set status = 'confirmado' where id = $1", [
        criado.id,
      ]);
      const editado = await editar(criado.id, {
        observacoes: 'confirmado com observação',
        inicio: iso('10:15'),
      });
      expect(editado.status).toBe('confirmado');
      expect(editado.observacoes).toBe('confirmado com observação');
      expect(editado.inicio.toISOString()).toBe('2027-01-11T13:15:00.000Z');
    });

    it.each(['em_atendimento', 'cliente_ausente'])(
      'status %s não é editável (422)',
      async (status) => {
        const prof = await profissional(`Estado ${status}`);
        const criado = await criar(prof, '10:00');
        await ambiente.poolAdmin.query('update agendamento set status = $2 where id = $1', [
          criado.id,
          status,
        ]);
        const erro = await capturarErro(editar(criado.id, { observacoes: 'x' }));
        expect(erro).toBeInstanceOf(RegraVioladaError);
        expect(campos(erro)).toEqual(['status']);
      },
    );

    it('início alcançado enquanto a edição espera a trava é 422', async () => {
      const prof = await profissional('Espera trava');
      const criado = await criar(prof, '10:00');
      const segurando = await ambiente.poolAdmin.connect();
      try {
        await segurando.query('begin');
        await segurando.query('select 1 from profissional where id = $1 for update', [prof]);
        const pendente = capturarErro(editar(criado.id, { inicio: iso('10:30') }));
        await esperarBloqueio(ambiente.poolAdmin);
        // O relógio anda enquanto a edição espera: o horário original já passou.
        m.relogio.definir(new Date(iso('10:01')));
        await segurando.query('commit');
        const erro = await pendente;
        expect(erro).toBeInstanceOf(RegraVioladaError);
        expect(campos(erro)).toEqual(['inicio']);
      } finally {
        segurando.release();
      }
    });
  });

  describe('concorrência', () => {
    it('trocas cruzadas repetidas terminam sem erro inesperado (sem 500)', async () => {
      const a = await profissional('Cruzada rep A');
      const b = await profissional('Cruzada rep B');
      for (let rodada = 0; rodada < 5; rodada++) {
        const hora = `${String(10 + rodada).padStart(2, '0')}:00`;
        const x = await criar(a, hora);
        const y = await criar(b, hora);
        const resultados = await Promise.allSettled([
          editar(x.id, { profissionalId: b }),
          editar(y.id, { profissionalId: a }),
        ]);
        for (const r of resultados) {
          if (r.status === 'rejected') {
            expect(
              r.reason instanceof RegraVioladaError || r.reason instanceof ConflitoDeHorarioError,
            ).toBe(true);
          }
        }
      }
    });

    it('edição simultânea a folga, desativação e criação termina só com erros de domínio', async () => {
      const origem = await profissional('Concorrente origem');
      const destino = await profissional('Concorrente destino');
      const criado = await criar(origem, '14:00');
      const resultados = await Promise.allSettled([
        editar(criado.id, { profissionalId: destino }),
        ambiente.poolAdmin.query(
          'insert into folga (tenant_id, profissional_id, data, criado_em, atualizado_em) values ($1, $2, $3, now(), now())',
          [BARBEARIA_A, destino, DIA],
        ),
        ambiente.poolAdmin.query('update profissional set ativo = false where id = $1', [destino]),
        criar(destino, '14:00'),
      ]);
      for (const r of resultados) {
        if (r.status === 'rejected') {
          const motivo = r.reason as unknown;
          const esperado =
            motivo instanceof RegraVioladaError ||
            motivo instanceof ConflitoDeHorarioError ||
            motivo instanceof AgendamentoNaoEncontradoError;
          expect(esperado, String(motivo)).toBe(true);
        }
      }
      const depois = await m.consultar.executar(
        BARBEARIA_A,
        c.contaAdmin,
        'administrador',
        criado.id,
      );
      expect([origem, destino]).toContain(depois.profissional.id);
    });
  });

  describe('isolamento e papéis', () => {
    it('barbearia B não edita agendamento da A (404)', async () => {
      const prof = await profissional('Isolamento');
      const criado = await criar(prof, '10:00');
      const erro = await capturarErro(
        editar(criado.id, { observacoes: 'de outra barbearia' }, BARBEARIA_B),
      );
      expect(erro).toBeInstanceOf(AgendamentoNaoEncontradoError);
    });

    it('barbeiro e cliente não editam (403), mesmo com o id certo', async () => {
      const prof = await profissional('Papeis');
      const criado = await criar(prof, '10:00');
      const servico = m.modulo.get(EditarAgendamento, { strict: false });
      for (const papel of ['barbeiro', 'cliente'] as const) {
        const erro = await capturarErro(
          servico.executar({
            barbeariaId: BARBEARIA_A,
            contaId: c.contaBarbeiroA,
            papel,
            id: criado.id,
            entrada: {
              profissionalId: undefined,
              servicoIds: undefined,
              inicio: undefined,
              observacoes: 'x',
            },
          }),
        );
        expect(erro).toBeInstanceOf(AgendamentoNaoPermitidoError);
      }
    });
  });

  describe('eventos e auditoria', () => {
    it('recusa por conflito não deixa evento nem auditoria; observações geram evento sem mudança de horário', async () => {
      const prof = await profissional('Eventos');
      const criado = await criar(prof, '10:00');
      await criar(prof, '12:00');
      const eventosAntes = await contar('evento_dominio', criado.id);
      const auditoriaAntes = await contar('auditoria', criado.id);
      const conflito = await capturarErro(
        editar(criado.id, { inicio: iso('11:50'), servicoIds: [c.corteA, c.barbaA] }),
      );
      expect(conflito).toBeInstanceOf(ConflitoDeHorarioError);
      expect(await contar('evento_dominio', criado.id)).toBe(eventosAntes);
      expect(await contar('auditoria', criado.id)).toBe(auditoriaAntes);

      const publicados = m.publicador.eventos.length;
      await editar(criado.id, { observacoes: 'só observação' });
      const novos = m.publicador.eventos.slice(publicados);
      expect(novos.map((e) => e.nome)).toEqual(['AgendamentoAlterado']);
      expect(novos[0]).toMatchObject({ mudouHorario: false, mudouProfissional: false });
    });
  });

  describe('horários para o cliente dono', () => {
    it('cliente dono consegue ver horários mesmo com item de serviço inativo no agendamento', async () => {
      const prof = await profissional('Dono inativo');
      const criado = await criar(prof, '10:00');
      await ambiente.poolAdmin.query('update servico set ativo = false where id = $1', [c.corteA]);
      // Dentro da janela do cliente (1 hora a 7 dias): um dia antes da segunda.
      m.relogio.definir(new Date('2027-01-10T12:00:00.000Z'));
      try {
        const horarios = await m.modulo.get(ConsultarHorarios, { strict: false }).executar({
          barbeariaId: BARBEARIA_A,
          contaId: c.contaClienteA,
          papel: 'cliente',
          filtro: {
            data: DIA,
            servicoIds: [c.corteA],
            profissionalId: prof,
            desconsiderarAgendamentoId: criado.id,
          },
        });
        expect(horarios.inicios.map((i) => i.hora)).toContain('10:00');
      } finally {
        await ambiente.poolAdmin.query('update servico set ativo = true where id = $1', [c.corteA]);
      }
    });
  });
});
