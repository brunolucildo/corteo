import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  AGORA,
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
  semearAgendamento,
  vincular,
  criarConta,
  type Cenario,
  type Montagem,
} from '../../../../test/agendamentos-integracao.js';
import { subirAmbienteBanco, type AmbienteBanco } from '../../../../test/ambiente-banco.js';
import type { Papel } from '../../../shared/autenticacao/papel.js';
import {
  AgendamentoNaoEncontradoError,
  AgendamentoNaoPermitidoError,
  ConflitoDeHorarioError,
  RegraVioladaError,
} from '../domain/erros.js';

// Dados FICTÍCIOS. Regras de criação, idempotência, cancelamento e consulta com PostgreSQL real.
const DIA = '2027-01-11';
/** Seis dias antes de `DIA`: o cliente só agenda até 7 dias à frente (spec 0012). */
const NA_JANELA = new Date('2027-01-05T12:00:00.000Z');
const iso = (hora: string, dia = DIA, offset = '-03:00') => `${dia}T${hora}:00${offset}`;
const INDISPONIVEL = 'Cliente, profissional ou serviço indisponível.';
const FORA_DO_HORARIO = 'O profissional não atende neste horário.';
const NO_PASSADO = 'O horário precisa ser no futuro.';
const CHAVE_REUTILIZADA = 'Esta Idempotency-Key já foi usada com outro conteúdo.';
const SO_ADMIN_MOTIVO = 'Só o administrador informa o motivo.';

describe('agendamentos: regras, idempotência, cancelamento e consulta (PostgreSQL real)', () => {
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

  beforeEach(() => {
    m.relogio.definir(AGORA);
  });

  async function novoProfissional(nome: string, servicos = [c.corteA]): Promise<string> {
    const id = await criarProfissional(ambiente.poolAdmin, BARBEARIA_A, nome);
    await jornadaCompleta(ambiente.poolAdmin, BARBEARIA_A, id);
    for (const s of servicos) await executarServico(ambiente.poolAdmin, BARBEARIA_A, id, s);
    return id;
  }

  function criar(
    papel: Papel,
    conta: string,
    entrada: Parameters<typeof pedido>[0],
    barbearia = BARBEARIA_A,
  ) {
    return m.criar.executar({
      barbeariaId: barbearia,
      contaId: conta,
      papel,
      entrada: pedido(entrada),
    });
  }

  const comoAdmin = (prof: string, hora: string, extra: Parameters<typeof pedido>[0] = {}) =>
    criar('administrador', c.contaAdmin, {
      clienteId: c.clienteA,
      profissionalId: prof,
      servicoIds: [c.corteA],
      inicio: iso(hora),
      ...extra,
    });

  async function contar(where: string, valores: unknown[]): Promise<number> {
    const r = await ambiente.poolAdmin.query<{ n: number }>(
      `select count(*)::int as n from ${where}`,
      valores,
    );
    return r.rows[0]?.n ?? -1;
  }

  async function eventos(id: string): Promise<string[]> {
    const r = await ambiente.poolAdmin.query<{ tipo: string }>(
      'select tipo from evento_dominio where agregado_id = $1 order by ocorrido_em, tipo',
      [id],
    );
    return r.rows.map((linha) => linha.tipo);
  }

  describe('criação: regras e papéis', () => {
    it('no passado é 422 (inclusive o instante exato de agora); nada é gravado', async () => {
      const prof = await novoProfissional('Passado');
      const erro = await capturarErro(
        comoAdmin(prof, '11:00', { inicio: '2026-12-22T09:00:00-03:00' }),
      );
      expect(erro).toBeInstanceOf(RegraVioladaError);
      expect((erro as RegraVioladaError).message).toBe(NO_PASSADO);
      const igual = await capturarErro(
        comoAdmin(prof, '09:00', { inicio: '2026-12-22T09:00:00-03:00' }),
      );
      expect(igual).toBeInstanceOf(RegraVioladaError);
      expect(await contar('agendamento where profissional_id = $1', [prof])).toBe(0);
    });

    it('fora da jornada, folga e ausência viram a mesma mensagem (422), sem revelar a causa', async () => {
      const prof = await novoProfissional('Fora');
      const foraDaJornada = await capturarErro(comoAdmin(prof, '20:00'));
      expect((foraDaJornada as RegraVioladaError).message).toBe(FORA_DO_HORARIO);
      await ambiente.poolAdmin.query(
        `insert into folga (tenant_id, profissional_id, criado_em, data, atualizado_em)
         values ($1, $2, now(), '2027-01-12', now())`,
        [BARBEARIA_A, prof],
      );
      const folga = await capturarErro(
        comoAdmin(prof, '10:00', { inicio: iso('10:00', '2027-01-12') }),
      );
      expect((folga as RegraVioladaError).message).toBe(FORA_DO_HORARIO);
    });

    it('serviço que o profissional não executa é 422 (mensagem própria)', async () => {
      const prof = await novoProfissional('Nao executa', [c.barbaA]);
      const erro = await capturarErro(comoAdmin(prof, '10:00'));
      expect(erro).toBeInstanceOf(RegraVioladaError);
      expect((erro as RegraVioladaError).message).toBe(
        'O profissional não executa todos os serviços escolhidos.',
      );
    });

    it('cliente inativo, profissional inativo e serviço inativo são 422 com a mesma mensagem', async () => {
      const inativo = await criarProfissional(
        ambiente.poolAdmin,
        BARBEARIA_A,
        'Inativo',
        null,
        false,
      );
      await jornadaCompleta(ambiente.poolAdmin, BARBEARIA_A, inativo);
      await executarServico(ambiente.poolAdmin, BARBEARIA_A, inativo, c.corteA);
      const clienteInativo = await criarClienteInativo();
      const servicoInativo = await criarServico(ambiente.poolAdmin, BARBEARIA_A, c.categoriaA, {
        nome: 'Inativo',
        ativo: false,
      });
      const prof = await novoProfissional('Ativo');
      await executarServico(ambiente.poolAdmin, BARBEARIA_A, prof, servicoInativo);
      const mensagens: string[] = [];
      for (const [cliente, profissional, servico] of [
        [clienteInativo, prof, c.corteA],
        [c.clienteA, inativo, c.corteA],
        [c.clienteA, prof, servicoInativo],
      ] as const) {
        const erro = await capturarErro(
          comoAdmin(profissional, '10:00', { clienteId: cliente, servicoIds: [servico] }),
        );
        expect(erro).toBeInstanceOf(RegraVioladaError);
        mensagens.push((erro as RegraVioladaError).message);
      }
      expect(new Set(mensagens)).toEqual(new Set([INDISPONIVEL]));
    });

    it('observações de 300 caracteres são aceitas; 301 é 422 e nada é gravado', async () => {
      const prof = await novoProfissional('Observacoes');
      const ok = await comoAdmin(prof, '10:00', { observacoes: 'a'.repeat(300) });
      expect(ok.observacoes).toHaveLength(300);
      const longo = await capturarErro(comoAdmin(prof, '11:00', { observacoes: 'b'.repeat(301) }));
      expect(longo).toBeInstanceOf(RegraVioladaError);
      expect(await contar('agendamento where profissional_id = $1', [prof])).toBe(1);
    });

    it('barbeiro não cria (403); cliente cria para si sem informar clienteId e não cria para outro (403)', async () => {
      const prof = await novoProfissional('Papeis');
      m.relogio.definir(NA_JANELA);
      expect(
        await capturarErro(
          criar('barbeiro', c.contaBarbeiroA, {
            clienteId: c.clienteA,
            profissionalId: prof,
            servicoIds: [c.corteA],
            inicio: iso('10:00'),
          }),
        ),
      ).toBeInstanceOf(AgendamentoNaoPermitidoError);
      const proprio = await criar('cliente', c.contaClienteA, {
        profissionalId: prof,
        servicoIds: [c.corteA],
        inicio: iso('10:00'),
      });
      expect(proprio.cliente.nome).toBe('Cliente A');
      const alheio = await capturarErro(
        criar('cliente', c.contaClienteA, {
          clienteId: c.clienteB,
          profissionalId: prof,
          servicoIds: [c.corteA],
          inicio: iso('11:00'),
        }),
      );
      expect(alheio).toBeInstanceOf(AgendamentoNaoPermitidoError);
    });

    it('cliente sem cadastro na barbearia não agenda (422), mesmo com conta vinculada', async () => {
      const semCadastro = await criarConta(ambiente.poolAdmin, 'Sem cadastro');
      await vincular(ambiente.poolAdmin, BARBEARIA_A, semCadastro, 'cliente');
      const prof = await novoProfissional('Sem cadastro');
      const erro = await capturarErro(
        criar('cliente', semCadastro, {
          profissionalId: prof,
          servicoIds: [c.corteA],
          inicio: iso('10:00'),
        }),
      );
      expect(erro).toBeInstanceOf(RegraVioladaError);
      expect((erro as RegraVioladaError).message).toBe(INDISPONIVEL);
    });
  });

  describe('idempotência', () => {
    it('repetição em sequência devolve o mesmo agendamento e não grava nem publica de novo', async () => {
      const prof = await novoProfissional('Seq');
      const a = await comoAdmin(prof, '10:00', { chave: 'chave-seq-0011' });
      const b = await comoAdmin(prof, '10:00', { chave: 'chave-seq-0011' });
      expect(b.id).toBe(a.id);
      expect(await contar('agendamento where profissional_id = $1', [prof])).toBe(1);
      expect(await eventos(a.id)).toEqual(['AgendamentoCriado']);
    });

    it('mesma chave com conteúdo diferente é 422 e não altera o original', async () => {
      const prof = await novoProfissional('Conteudo');
      const a = await comoAdmin(prof, '10:00', { chave: 'chave-conteudo-0011' });
      const erro = await capturarErro(comoAdmin(prof, '11:00', { chave: 'chave-conteudo-0011' }));
      expect(erro).toBeInstanceOf(RegraVioladaError);
      expect((erro as RegraVioladaError).message).toBe(CHAVE_REUTILIZADA);
      expect(await contar('agendamento where profissional_id = $1', [prof])).toBe(1);
      expect(a.inicio.toISOString()).toBe('2027-01-11T13:00:00.000Z');
    });

    it('a mesma chave em contas diferentes ou em barbearias diferentes não colide', async () => {
      const prof = await novoProfissional('Contas');
      const outraConta = await criarConta(ambiente.poolAdmin, 'Outro admin');
      await vincular(ambiente.poolAdmin, BARBEARIA_A, outraConta, 'administrador');
      const a = await comoAdmin(prof, '10:00', { chave: 'chave-compartilhada' });
      const b = await criar('administrador', outraConta, {
        clienteId: c.clienteA,
        profissionalId: prof,
        servicoIds: [c.corteA],
        inicio: iso('11:00'),
        chave: 'chave-compartilhada',
      });
      expect(b.id).not.toBe(a.id);
      const profB = await criarProfissional(ambiente.poolAdmin, BARBEARIA_B, 'Prof B chave');
      await jornadaCompleta(ambiente.poolAdmin, BARBEARIA_B, profB);
      await executarServico(ambiente.poolAdmin, BARBEARIA_B, profB, c.corteB);
      const d = await criar(
        'administrador',
        c.contaAdminB,
        {
          clienteId: c.clienteB,
          profissionalId: profB,
          servicoIds: [c.corteB],
          inicio: iso('10:00'),
          chave: 'chave-compartilhada',
        },
        BARBEARIA_B,
      );
      expect(d.id).not.toBe(a.id);
    });

    it('409 não prende a chave: depois de liberar o horário, a mesma chave e o mesmo conteúdo criam', async () => {
      const prof = await novoProfissional('Conflito chave');
      const ocupante = await comoAdmin(prof, '10:00');
      const recusado = await capturarErro(comoAdmin(prof, '10:00', { chave: 'chave-409-0011' }));
      expect(recusado).toBeInstanceOf(ConflitoDeHorarioError);
      await m.cancelar.executar({
        barbeariaId: BARBEARIA_A,
        contaId: c.contaAdmin,
        papel: 'administrador',
        id: ocupante.id,
        motivo: null,
      });
      const criado = await comoAdmin(prof, '10:00', { chave: 'chave-409-0011' });
      expect(criado.status).toBe('agendado');
    });

    it('422 não prende a chave: após recusa por passado, a mesma chave com outro horário futuro cria', async () => {
      const prof = await novoProfissional('Passado chave');
      const recusado = await capturarErro(
        comoAdmin(prof, '09:00', { inicio: '2026-12-22T09:00:00-03:00', chave: 'chave-422-0011' }),
      );
      expect(recusado).toBeInstanceOf(RegraVioladaError);
      const criado = await comoAdmin(prof, '10:00', { chave: 'chave-422-0011' });
      expect(criado.inicio.toISOString()).toBe('2027-01-11T13:00:00.000Z');
    });

    it('repetição depois que o horário já começou devolve o existente (201), sem a checagem de passado', async () => {
      const prof = await novoProfissional('Apos inicio');
      const a = await comoAdmin(prof, '10:00', { chave: 'chave-inicio-0011' });
      m.relogio.definir(new Date('2027-01-11T14:00:00.000Z'));
      const b = await comoAdmin(prof, '10:00', { chave: 'chave-inicio-0011' });
      expect(b.id).toBe(a.id);
    });
  });

  describe('cancelamento', () => {
    async function agendadoParaCliente(prof: string, hora: string): Promise<string> {
      m.relogio.definir(NA_JANELA);
      const criado = await criar('cliente', c.contaClienteA, {
        profissionalId: prof,
        servicoIds: [c.corteA],
        inicio: iso(hora),
      });
      return criado.id;
    }

    const cancelarComo = (
      papel: Papel,
      conta: string,
      id: string,
      motivo: unknown = null,
      barbearia = BARBEARIA_A,
    ) => m.cancelar.executar({ barbeariaId: barbearia, contaId: conta, papel, id, motivo });

    it('cliente a 90 minutos do início é 422', async () => {
      const prof = await novoProfissional('Noventa');
      const id = await agendadoParaCliente(prof, '10:00');
      m.relogio.definir(new Date('2027-01-11T11:30:00.000Z'));
      const erro = await capturarErro(cancelarComo('cliente', c.contaClienteA, id));
      expect(erro).toBeInstanceOf(RegraVioladaError);
      expect((erro as RegraVioladaError).message).toBe(
        'O cancelamento precisa ser feito até 2 horas antes do horário.',
      );
    });

    it('cliente exatamente 2 horas antes cancela (limite aceito)', async () => {
      const prof = await novoProfissional('Duas horas');
      const id = await agendadoParaCliente(prof, '10:00');
      m.relogio.definir(new Date('2027-01-11T11:00:00.000Z'));
      const cancelado = await cancelarComo('cliente', c.contaClienteA, id);
      expect(cancelado.status).toBe('cancelado');
      expect(cancelado).not.toHaveProperty('motivoCancelamento');
    });

    it('no instante do início: administrador e cliente recebem 422', async () => {
      const prof = await novoProfissional('Inicio');
      const id = await agendadoParaCliente(prof, '10:00');
      m.relogio.definir(new Date('2027-01-11T13:00:00.000Z'));
      expect(await capturarErro(cancelarComo('administrador', c.contaAdmin, id))).toBeInstanceOf(
        RegraVioladaError,
      );
      expect(await capturarErro(cancelarComo('cliente', c.contaClienteA, id))).toBeInstanceOf(
        RegraVioladaError,
      );
    });

    it('cliente cancelando agendamento alheio na mesma barbearia é 403; de outra barbearia é 404', async () => {
      const prof = await novoProfissional('Alheio');
      const id = await agendadoParaCliente(prof, '15:00');
      expect(
        await capturarErro(cancelarComo('cliente', c.contaClienteB, id, null, BARBEARIA_B)),
      ).toBeInstanceOf(AgendamentoNaoEncontradoError);
      const outroCliente = await criarConta(ambiente.poolAdmin, 'Cliente alheio');
      await vincular(ambiente.poolAdmin, BARBEARIA_A, outroCliente, 'cliente');
      const cadastroAlheio = await criarClienteComConta(outroCliente);
      expect(cadastroAlheio).toBeTruthy();
      expect(await capturarErro(cancelarComo('cliente', outroCliente, id))).toBeInstanceOf(
        AgendamentoNaoPermitidoError,
      );
      expect(
        await capturarErro(cancelarComo('administrador', c.contaAdminB, id, null, BARBEARIA_B)),
      ).toBeInstanceOf(AgendamentoNaoEncontradoError);
    });

    it('concluído não cancela (422); semeado pelo papel administrativo', async () => {
      const prof = await novoProfissional('Concluido');
      const id = await semearAgendamento(ambiente.poolAdmin, {
        barbearia: BARBEARIA_A,
        cliente: c.clienteA,
        profissional: prof,
        inicio: new Date('2027-01-11T13:00:00Z'),
        fim: new Date('2027-01-11T13:30:00Z'),
        status: 'concluido',
      });
      expect(await capturarErro(cancelarComo('administrador', c.contaAdmin, id))).toBeInstanceOf(
        RegraVioladaError,
      );
    });

    it('repetição do cancelamento não grava histórico nem evento de novo', async () => {
      const prof = await novoProfissional('Repeticao');
      const criado = await comoAdmin(prof, '16:00');
      await cancelarComo('administrador', c.contaAdmin, criado.id, 'Motivo fictício');
      const segunda = await cancelarComo('administrador', c.contaAdmin, criado.id, null);
      expect(segunda.status).toBe('cancelado');
      expect(segunda.motivoCancelamento).toBe('Motivo fictício');
      expect(segunda.historico).toHaveLength(2);
      expect(await eventos(criado.id)).toEqual(['AgendamentoCancelado', 'AgendamentoCriado']);
    });

    it('motivo: só o administrador grava; o cliente enviando motivo é 422', async () => {
      const prof = await novoProfissional('Motivo');
      const id = await agendadoParaCliente(prof, '17:00');
      const erro = await capturarErro(cancelarComo('cliente', c.contaClienteA, id, 'Não posso ir'));
      expect(erro).toBeInstanceOf(RegraVioladaError);
      expect((erro as RegraVioladaError).message).toBe(SO_ADMIN_MOTIVO);
      const criado = await comoAdmin(prof, '18:00');
      const cancelado = await cancelarComo(
        'administrador',
        c.contaAdmin,
        criado.id,
        'Motivo fictício',
      );
      expect(cancelado.motivoCancelamento).toBe('Motivo fictício');
    });
  });

  describe('consulta e listagem', () => {
    it('consulta: alheio e de outro papel é 404; barbeiro sem profissional vê lista vazia; admin vê o detalhe', async () => {
      const prof = await novoProfissional('Consulta');
      const criado = await comoAdmin(prof, '09:00', { observacoes: 'Observação fictícia' });
      expect(
        await capturarErro(
          m.consultar.executar(BARBEARIA_A, c.contaSemProfissional, 'barbeiro', criado.id),
        ),
      ).toBeInstanceOf(AgendamentoNaoEncontradoError);
      expect(
        await capturarErro(
          m.consultar.executar(BARBEARIA_A, c.contaClienteB, 'cliente', criado.id),
        ),
      ).toBeInstanceOf(AgendamentoNaoEncontradoError);
      expect(
        await capturarErro(
          m.consultar.executar(BARBEARIA_B, c.contaAdminB, 'administrador', criado.id),
        ),
      ).toBeInstanceOf(AgendamentoNaoEncontradoError);
      const lido = await m.consultar.executar(
        BARBEARIA_A,
        c.contaAdmin,
        'administrador',
        criado.id,
      );
      expect(lido.cliente.id).toBe(c.clienteA);
      expect(lido.observacoes).toBe('Observação fictícia');
      expect(lido.historico[0]?.atorPapel).toBe('administrador');
      const lista = await m.listar.executar(BARBEARIA_A, c.contaSemProfissional, 'barbeiro', {
        pagina: 1,
        tamanho: 20,
        direcao: 'asc',
      });
      expect(lista).toEqual({ itens: [], pagina: 1, tamanho: 20, total: 0 });
    });

    it('consulta do cliente e do barbeiro não traz cliente.id, ator, motivo nem o histórico do ator', async () => {
      // O barbeiro da cena está associado a `profissionalA`: o agendamento é dele.
      m.relogio.definir(NA_JANELA);
      const criado = await criar('cliente', c.contaClienteA, {
        profissionalId: c.profissionalA,
        servicoIds: [c.corteA],
        inicio: iso('14:00'),
      });
      const doCliente = await m.consultar.executar(
        BARBEARIA_A,
        c.contaClienteA,
        'cliente',
        criado.id,
      );
      expect(doCliente.cliente).toEqual({ nome: 'Cliente A' });
      expect(doCliente).not.toHaveProperty('motivoCancelamento');
      expect(doCliente.historico[0]).not.toHaveProperty('atorContaId');
      expect(doCliente.historico[0]).not.toHaveProperty('atorPapel');
      const doBarbeiro = await m.consultar.executar(
        BARBEARIA_A,
        c.contaBarbeiroA,
        'barbeiro',
        criado.id,
      );
      expect(doBarbeiro.cliente).toEqual({ nome: 'Cliente A' });
    });

    it('listagem: filtros, dia no fuso da barbearia, status por vírgula, ordem, paginação e A x B', async () => {
      const prof = await novoProfissional('Listagem');
      const tarde = await comoAdmin(prof, '12:00');
      const cedo = await comoAdmin(prof, '08:30');
      // 23:30 de 10/01 em São Paulo é 02:30Z de 11/01: o dia local é 10/01.
      await semearAgendamento(ambiente.poolAdmin, {
        barbearia: BARBEARIA_A,
        cliente: c.clienteA,
        profissional: prof,
        inicio: new Date('2027-01-11T02:30:00Z'),
        fim: new Date('2027-01-11T03:00:00Z'),
        status: 'confirmado',
      });
      const base = { pagina: 1, tamanho: 50, direcao: 'asc' as const, profissionalId: prof };
      const doDia = await m.listar.executar(BARBEARIA_A, c.contaAdmin, 'administrador', {
        ...base,
        de: '2027-01-11',
        ate: '2027-01-11',
      });
      expect(doDia.total).toBe(2);
      expect(doDia.itens.map((i) => i.id)).toEqual([cedo.id, tarde.id]);
      const comConfirmado = await m.listar.executar(BARBEARIA_A, c.contaAdmin, 'administrador', {
        ...base,
        status: ['confirmado', 'agendado'],
      });
      expect(comConfirmado.total).toBe(3);
      const desc = await m.listar.executar(BARBEARIA_A, c.contaAdmin, 'administrador', {
        ...base,
        direcao: 'desc',
      });
      expect(desc.itens.map((i) => i.inicio.getTime())).toEqual(
        [...desc.itens.map((i) => i.inicio.getTime())].sort((x, y) => y - x),
      );
      const pagina2 = await m.listar.executar(BARBEARIA_A, c.contaAdmin, 'administrador', {
        ...base,
        pagina: 2,
        tamanho: 1,
      });
      expect(pagina2.total).toBe(3);
      expect(pagina2.itens).toHaveLength(1);
      const porServico = await m.listar.executar(BARBEARIA_A, c.contaAdmin, 'administrador', {
        ...base,
        servicoId: c.barbaA,
      });
      expect(porServico.total).toBe(0);
      const doB = await m.listar.executar(BARBEARIA_B, c.contaAdminB, 'administrador', {
        pagina: 1,
        tamanho: 50,
        direcao: 'asc',
        profissionalId: prof,
      });
      expect(doB.total).toBe(0);
    });

    it('listagem do cliente só traz os seus, sem observações nem motivo, e sem a lista de histórico', async () => {
      const prof = await novoProfissional('Lista cliente');
      await comoAdmin(prof, '19:00', { observacoes: 'Sentinela fictícia de lista' });
      const lista = await m.listar.executar(BARBEARIA_A, c.contaClienteB, 'cliente', {
        pagina: 1,
        tamanho: 50,
        direcao: 'asc',
        profissionalId: prof,
      });
      expect(lista.total).toBe(0);
      const doA = await m.listar.executar(BARBEARIA_A, c.contaClienteA, 'cliente', {
        pagina: 1,
        tamanho: 50,
        direcao: 'asc',
        profissionalId: prof,
      });
      expect(doA.total).toBeGreaterThan(0);
      for (const item of doA.itens) {
        expect(item).not.toHaveProperty('observacoes');
        expect(item).not.toHaveProperty('historico');
        expect(item.cliente).not.toHaveProperty('id');
      }
    });
  });

  async function criarClienteInativo(): Promise<string> {
    const r = await ambiente.poolAdmin.query<{ id: string }>(
      `insert into cliente (tenant_id, nome, ativo, criado_em, atualizado_em)
       values ($1, 'Cliente Inativo', false, now(), now()) returning id`,
      [BARBEARIA_A],
    );
    return r.rows[0]!.id;
  }

  async function criarClienteComConta(conta: string): Promise<string> {
    const r = await ambiente.poolAdmin.query<{ id: string }>(
      `insert into cliente (tenant_id, conta_id, nome, ativo, criado_em, atualizado_em)
       values ($1, $2, 'Cliente Alheio', true, now(), now()) returning id`,
      [BARBEARIA_A, conta],
    );
    return r.rows[0]!.id;
  }
});
