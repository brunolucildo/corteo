import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { subirAmbienteBanco, type AmbienteBanco } from '../../../../test/ambiente-banco.js';
import {
  criarCategoriaFicticia,
  criarServicoFicticio,
  servicosDaBarbeariaComExecutor,
} from '../../../../test/contrato-servicos.js';
import { RelogioFixo } from '../../../../test/relogio-fixo.js';
import { ExecutorTransacionalPostgres } from '../../../infrastructure/executor-transacional-postgres.js';
import type { ServicosDaBarbearia } from '../../servicos/index.js';
import { AlterarProfissional } from '../application/alterar-profissional.js';
import { CriarProfissional } from '../application/criar-profissional.js';
import { ConsultarProfissional } from '../application/consultar-profissional.js';
import { VisaoDeProfissionais } from '../application/visao.js';
import { RepositorioProfissionalPostgres } from './repositorio-profissional-postgres.js';
import type { EntradaProfissional } from '../domain/profissional.js';

// Dados FICTÍCIOS. Fatia 2 da spec 0007 em PostgreSQL real: alteração e ativação com auditoria.
const BARBEARIA_A = '11111111-1111-4111-8111-111111111111';
const T0 = new Date('2026-12-22T12:00:00.000Z');
const T1 = new Date('2026-12-22T13:00:00.000Z');

/** Repositório que falha ao auditar: prova que a falha desfaz a alteração inteira. */
class RepositorioQueFalhaAoAuditar extends RepositorioProfissionalPostgres {
  override async auditar(): Promise<void> {
    throw new Error('falha_simulada_na_auditoria');
  }
}

/** `EntradaProfissional` exige as três chaves (o controller sempre as passa); o que não é enviado vai `undefined`. */
function entradaDe(
  parcial: Partial<Record<'nomeExibicao' | 'ativo' | 'servicoIds', unknown>>,
): EntradaProfissional {
  return { nomeExibicao: undefined, ativo: undefined, servicoIds: undefined, ...parcial };
}

describe('profissionais: alteração e ativação com auditoria (PostgreSQL real, spec 0007 fatia 2)', () => {
  let ambiente: AmbienteBanco;
  let pool: pg.Pool;
  let executor: ExecutorTransacionalPostgres;
  let repositorio: RepositorioProfissionalPostgres;
  let servicosDaBarbearia: ServicosDaBarbearia;
  let visao: VisaoDeProfissionais;
  let servicoAtivo: string;
  let atorConta: string;
  const relogioCriacao = new RelogioFixo(T0);
  const relogioAlteracao = new RelogioFixo(T1);

  beforeAll(async () => {
    ambiente = await subirAmbienteBanco();
    await ambiente.poolAdmin.query(
      `insert into barbearia (id, nome, codigo_entrada, fuso_horario) values ($1, 'Barbearia A Fictícia', 'AAAAAAAA', 'UTC')`,
      [BARBEARIA_A],
    );
    pool = new pg.Pool({ connectionString: ambiente.urlApp, max: 4 });
    executor = new ExecutorTransacionalPostgres(pool);
    const categoria = await criarCategoriaFicticia(ambiente.poolAdmin, BARBEARIA_A, 'Cabelo');
    servicoAtivo = await criarServicoFicticio(ambiente.poolAdmin, BARBEARIA_A, categoria, 'Corte');
    const r = await ambiente.poolAdmin.query<{ id: string }>(
      'insert into conta (nome, email, senha_hash, criada_em) values ($1, $2, $3, now()) returning id',
      ['Administradora Ficticia', `adm.${randomUUID()}@exemplo.invalid`, '$argon2id$ficticio'],
    );
    atorConta = r.rows[0]!.id;
    await ambiente.poolAdmin.query(
      `insert into vinculo (tenant_id, conta_id, papel, ativo, criado_em, atualizado_em)
       values ($1, $2, 'administrador', true, now(), now())`,
      [BARBEARIA_A, atorConta],
    );
    repositorio = new RepositorioProfissionalPostgres();
    servicosDaBarbearia = await servicosDaBarbeariaComExecutor(executor);
    visao = new VisaoDeProfissionais(repositorio, servicosDaBarbearia);
  }, 180_000);

  afterAll(async () => {
    await pool?.end().catch(() => undefined);
    await ambiente?.parar();
  });

  function alterador(relogio = relogioAlteracao, repo = repositorio): AlterarProfissional {
    return new AlterarProfissional(executor, repo, servicosDaBarbearia, visao, relogio);
  }

  async function criarProfissional(nome: string, servicoIds: string[] = []): Promise<string> {
    const criar = new CriarProfissional(
      executor,
      repositorio,
      servicosDaBarbearia,
      visao,
      relogioCriacao,
    );
    return (await criar.executar(BARBEARIA_A, entradaDe({ nomeExibicao: nome, servicoIds }))).id;
  }

  /** Estado gravado, lido pelo papel administrativo (preparação e conferência, não exercita o código). */
  async function lerDireto(id: string) {
    const r = await ambiente.poolAdmin.query<{
      nome_exibicao: string;
      ativo: boolean;
      conta_id: string | null;
      atualizado_em: Date;
    }>('select nome_exibicao, ativo, conta_id, atualizado_em from profissional where id = $1', [
      id,
    ]);
    return r.rows[0]!;
  }

  async function auditoriasDe(id: string): Promise<string[]> {
    const r = await ambiente.poolAdmin.query<{ acao: string }>(
      "select acao from auditoria where grupo = 'profissionais' and alvo_id = $1 order by ocorrida_em",
      [id],
    );
    return r.rows.map((linha) => linha.acao);
  }

  it('PATCH sem mudança não toca atualizado_em nem audita, e devolve o estado atual', async () => {
    const id = await criarProfissional('Sem Mudanca');
    const antes = await lerDireto(id);
    const resultado = await alterador().executar({
      barbeariaId: BARBEARIA_A,
      atorContaId: atorConta,
      id,
      entrada: entradaDe({ nomeExibicao: 'Sem Mudanca', ativo: true, servicoIds: [] }),
    });
    expect(resultado.id).toBe(id);
    const depois = await lerDireto(id);
    expect(depois.atualizado_em.getTime()).toBe(antes.atualizado_em.getTime());
    expect(await auditoriasDe(id)).toEqual([]);
  });

  it('mudar só o nome atualiza atualizado_em e não audita (não é ativação)', async () => {
    const id = await criarProfissional('Nome Antigo');
    await alterador().executar({
      barbeariaId: BARBEARIA_A,
      atorContaId: atorConta,
      id,
      entrada: entradaDe({ nomeExibicao: '  Nome   Novo ' }),
    });
    const depois = await lerDireto(id);
    expect(depois.nome_exibicao).toBe('Nome Novo');
    expect(depois.atualizado_em.getTime()).toBe(T1.getTime());
    expect(await auditoriasDe(id)).toEqual([]);
  });

  it('desativar grava ativo=false, audita profissional.desativado e reativar audita profissional.ativado', async () => {
    const id = await criarProfissional('Desativavel');
    await alterador().executar({
      barbeariaId: BARBEARIA_A,
      atorContaId: atorConta,
      id,
      entrada: entradaDe({ ativo: false }),
    });
    expect((await lerDireto(id)).ativo).toBe(false);
    await alterador().executar({
      barbeariaId: BARBEARIA_A,
      atorContaId: atorConta,
      id,
      entrada: entradaDe({ ativo: true }),
    });
    expect((await lerDireto(id)).ativo).toBe(true);
    expect(await auditoriasDe(id)).toEqual(['profissional.desativado', 'profissional.ativado']);
  });

  it('falha na auditoria desfaz tudo: nome, ativo e atualizado_em continuam como estavam', async () => {
    const id = await criarProfissional('Tudo Ou Nada');
    const antes = await lerDireto(id);
    const falhando = alterador(relogioAlteracao, new RepositorioQueFalhaAoAuditar());
    await expect(
      falhando.executar({
        barbeariaId: BARBEARIA_A,
        atorContaId: atorConta,
        id,
        entrada: entradaDe({ nomeExibicao: 'Nome Que Nao Pode Ficar', ativo: false }),
      }),
    ).rejects.toThrow('falha_simulada_na_auditoria');
    const depois = await lerDireto(id);
    expect(depois.nome_exibicao).toBe(antes.nome_exibicao);
    expect(depois.ativo).toBe(true);
    expect(depois.atualizado_em.getTime()).toBe(antes.atualizado_em.getTime());
    expect(await auditoriasDe(id)).toEqual([]);
  });

  it('desativar mantém os serviços executados e a ligação com o serviço', async () => {
    const id = await criarProfissional('Com Servico', [servicoAtivo]);
    await alterador().executar({
      barbeariaId: BARBEARIA_A,
      atorContaId: atorConta,
      id,
      entrada: entradaDe({ ativo: false }),
    });
    const ligacoes = await ambiente.poolAdmin.query(
      'select servico_id from profissional_servico where profissional_id = $1',
      [id],
    );
    expect(ligacoes.rows.map((l) => l.servico_id)).toEqual([servicoAtivo]);
    const visto = await new ConsultarProfissional(executor, repositorio, visao).executar(
      BARBEARIA_A,
      'administrador',
      id,
    );
    expect(visto.ativo).toBe(false);
    expect(visto.servicos.map((s) => s.id)).toEqual([servicoAtivo]);
  });

  it('desativar não toca o vínculo de conta: conta_id e o vínculo ficam como estavam', async () => {
    const id = await criarProfissional('Com Conta');
    const contaDaPessoa = (
      await ambiente.poolAdmin.query<{ id: string }>(
        'insert into conta (nome, email, senha_hash, criada_em) values ($1, $2, $3, now()) returning id',
        ['Pessoa Ficticia', `vin.${randomUUID()}@exemplo.invalid`, '$argon2id$ficticio'],
      )
    ).rows[0]!.id;
    await ambiente.poolAdmin.query(
      `insert into vinculo (tenant_id, conta_id, papel, ativo, criado_em, atualizado_em)
       values ($1, $2, 'barbeiro', true, now(), now())`,
      [BARBEARIA_A, contaDaPessoa],
    );
    await ambiente.poolAdmin.query('update profissional set conta_id = $2 where id = $1', [
      id,
      contaDaPessoa,
    ]);
    const vinculoAntes = await ambiente.poolAdmin.query(
      'select papel, ativo, atualizado_em from vinculo where tenant_id = $1 and conta_id = $2',
      [BARBEARIA_A, contaDaPessoa],
    );
    await alterador().executar({
      barbeariaId: BARBEARIA_A,
      atorContaId: atorConta,
      id,
      entrada: entradaDe({ ativo: false }),
    });
    expect((await lerDireto(id)).conta_id).toBe(contaDaPessoa);
    const vinculoDepois = await ambiente.poolAdmin.query(
      'select papel, ativo, atualizado_em from vinculo where tenant_id = $1 and conta_id = $2',
      [BARBEARIA_A, contaDaPessoa],
    );
    expect(vinculoDepois.rows).toEqual(vinculoAntes.rows);
  });
});
