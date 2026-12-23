// Auxiliares dos testes de integração do módulo `profissionais` (spec 0007). Dados FICTÍCIOS.
// O contrato `ServicosDaBarbearia` é obtido pelo módulo `servicos` (contrato público, ADR 0003), e não
// pela infraestrutura dele. A preparação de categorias e serviços é feita pelo papel administrativo.
import 'reflect-metadata';
import { Global, Module } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type pg from 'pg';
import { ServicosDaBarbearia, ServicosModule } from '../src/modules/servicos/index.js';
import { ExecutorTransacional } from '../src/shared/executor-transacional.js';
import { Relogio } from '../src/shared/relogio.js';
import { RelogioFixo } from './relogio-fixo.js';

@Global()
@Module({
  providers: [{ provide: Relogio, useValue: new RelogioFixo() }],
  exports: [Relogio],
})
class RelogioDeTeste {}

/** Cria, por injeção, o módulo `servicos` com o executor dado e devolve o contrato público. */
export async function servicosDaBarbeariaComExecutor(
  executor: ExecutorTransacional,
): Promise<ServicosDaBarbearia> {
  @Global()
  @Module({
    providers: [{ provide: ExecutorTransacional, useValue: executor }],
    exports: [ExecutorTransacional],
  })
  class ExecutorDeTeste {}

  const modulo = await Test.createTestingModule({
    imports: [ExecutorDeTeste, RelogioDeTeste, ServicosModule],
  }).compile();
  return modulo.get(ServicosDaBarbearia);
}

/** Categoria ativa, inserida pelo papel administrativo (preparação de cenário). */
export async function criarCategoriaFicticia(
  administrativo: pg.Pool,
  barbearia: string,
  nome: string,
): Promise<string> {
  const r = await administrativo.query<{ id: string }>(
    `insert into categoria_servico (tenant_id, nome, ativa, criado_em, atualizado_em)
     values ($1, $2, true, now(), now()) returning id`,
    [barbearia, nome],
  );
  return r.rows[0]!.id;
}

/** Serviço com preço e duração fixos, inserido pelo papel administrativo (preparação de cenário). */
export async function criarServicoFicticio(
  administrativo: pg.Pool,
  barbearia: string,
  categoriaId: string,
  nome: string,
): Promise<string> {
  const r = await administrativo.query<{ id: string }>(
    `insert into servico (tenant_id, categoria_id, nome, descricao, preco_centavos, duracao_minutos,
                          tempo_adicional_minutos, ativo, criado_em, atualizado_em)
     values ($1, $2, $3, null, 3000, 30, 0, true, now(), now()) returning id`,
    [barbearia, categoriaId, nome],
  );
  return r.rows[0]!.id;
}
