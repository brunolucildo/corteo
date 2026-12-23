import 'reflect-metadata';
import { BadRequestException, ForbiddenException, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { describe, expect, it } from 'vitest';
import { GuardaBarbearia } from './guarda-barbearia.js';
import { Papeis, SemBarbearia } from './marcacoes-barbearia.js';
import { Publica } from './publica.js';
import { ResolvedorVinculo, type VinculoResolvido } from './resolvedor-vinculo.js';

// Identificadores FICTÍCIOS.
const BARBEARIA = '11111111-1111-4111-8111-111111111111';

class Rotas {
  @Publica()
  publica(): void {}

  @SemBarbearia()
  semBarbearia(): void {}

  @Papeis('administrador')
  soAdministrador(): void {}

  semMarcacao(): void {}
}

class ResolvedorFixo extends ResolvedorVinculo {
  chamadas = 0;

  constructor(private readonly vinculo: VinculoResolvido | undefined) {
    super();
  }

  async resolver(): Promise<VinculoResolvido | undefined> {
    this.chamadas += 1;
    return this.vinculo;
  }
}

function contexto(rota: keyof Rotas, req: object): ExecutionContext {
  return {
    getHandler: () => Rotas.prototype[rota],
    getClass: () => Rotas,
    switchToHttp: () => ({ getRequest: () => req }),
  } as unknown as ExecutionContext;
}

function requisicao(cabecalho?: string): { headers: object; contaAutenticada: object } {
  return {
    headers: cabecalho === undefined ? {} : { 'x-barbearia': cabecalho },
    contaAutenticada: { contaId: 'conta-ficticia', sessaoId: 'sessao-ficticia' },
  };
}

const vinculo = (papel: VinculoResolvido['papel']): VinculoResolvido => ({
  vinculoId: 'vinculo-ficticio',
  barbeariaId: BARBEARIA,
  papel,
});

describe('GuardaBarbearia', () => {
  const guarda = (resolvedor: ResolvedorVinculo) =>
    new GuardaBarbearia(new Reflector(), resolvedor);

  it.each(['publica', 'semBarbearia'] as const)(
    'rota %s não exige cabeçalho nem consulta vínculo',
    async (rota) => {
      const resolvedor = new ResolvedorFixo(undefined);

      await expect(guarda(resolvedor).canActivate(contexto(rota, requisicao()))).resolves.toBe(
        true,
      );
      expect(resolvedor.chamadas).toBe(0);
    },
  );

  it.each([undefined, '', 'nao-e-uuid', `${BARBEARIA}, ${BARBEARIA}`])(
    'cabeçalho %j é 400 sem consultar vínculo',
    async (cabecalho) => {
      const resolvedor = new ResolvedorFixo(vinculo('administrador'));

      await expect(
        guarda(resolvedor).canActivate(contexto('soAdministrador', requisicao(cabecalho))),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(resolvedor.chamadas).toBe(0);
    },
  );

  it('sem vínculo ativo é 403', async () => {
    await expect(
      guarda(new ResolvedorFixo(undefined)).canActivate(
        contexto('soAdministrador', requisicao(BARBEARIA)),
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it.each(['cliente', 'barbeiro'] as const)('%s em rota de administrador é 403', async (papel) => {
    await expect(
      guarda(new ResolvedorFixo(vinculo(papel))).canActivate(
        contexto('soAdministrador', requisicao(BARBEARIA)),
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('rota sem marcação nega mesmo o administrador', async () => {
    await expect(
      guarda(new ResolvedorFixo(vinculo('administrador'))).canActivate(
        contexto('semMarcacao', requisicao(BARBEARIA)),
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('com o papel exigido libera e anota o vínculo na requisição', async () => {
    const req = requisicao(BARBEARIA);

    await expect(
      guarda(new ResolvedorFixo(vinculo('administrador'))).canActivate(
        contexto('soAdministrador', req),
      ),
    ).resolves.toBe(true);
    expect(req).toHaveProperty('vinculoAutenticado', vinculo('administrador'));
  });
});
