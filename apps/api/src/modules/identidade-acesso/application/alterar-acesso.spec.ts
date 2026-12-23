import { describe, expect, it } from 'vitest';
import { RelogioFixo } from '../../../../test/relogio-fixo.js';
import { PublicadorEventosEmProcesso } from '../../../infrastructure/publicador-eventos-em-processo.js';
import type { Papel } from '../../../shared/autenticacao/papel.js';
import type { VinculoDeClienteCriado } from '../../../shared/eventos.js';
import type { ResultadoAlteracaoAcesso } from '../domain/repositorios.js';
import { AlterarAcesso } from './alterar-acesso.js';
import { AcessoNaoEncontradoError } from './erros.js';

// Identificadores FICTÍCIOS.
const BARBEARIA = '11111111-1111-4111-8111-111111111111';
const ALVO = '44444444-4444-4444-8444-444444444444';

const alterado = (papel: Papel, papelAnterior: Papel): ResultadoAlteracaoAcesso => ({
  tipo: 'alterado',
  contaId: 'conta-ficticia',
  papelAnterior,
  acesso: { id: ALVO, nome: 'Pessoa Ficticia', papel, ativo: true, criadoEm: new Date(0) },
});

async function executar(resultado: ResultadoAlteracaoAcesso, alvoId = ALVO) {
  const eventos: VinculoDeClienteCriado[] = [];
  const publicador = new PublicadorEventosEmProcesso();
  publicador.assinar<VinculoDeClienteCriado>('VinculoDeClienteCriado', async (e) => {
    eventos.push(e);
  });
  const caso = new AlterarAcesso({ alterar: async () => resultado }, publicador, new RelogioFixo());
  await caso.executar({
    barbeariaId: BARBEARIA,
    ator: { vinculoId: 'ator', contaId: 'conta-ator' },
    alvoId,
    mudanca: { papel: 'cliente' },
  });
  return eventos;
}

describe('alterar acesso', () => {
  it('papel que passa a ser cliente publica o evento', async () => {
    await expect(executar(alterado('cliente', 'barbeiro'))).resolves.toEqual([
      {
        nome: 'VinculoDeClienteCriado',
        vinculoId: ALVO,
        contaId: 'conta-ficticia',
        tenantId: BARBEARIA,
        atorContaId: 'conta-ator',
      },
    ]);
  });

  it.each([
    ['cliente que só mudou de estado', alterado('cliente', 'cliente')],
    ['outro papel', alterado('barbeiro', 'cliente')],
  ])('%s não publica', async (_nome, resultado) => {
    await expect(executar(resultado)).resolves.toEqual([]);
  });

  it('id que não é UUID é "não encontrado"', async () => {
    await expect(executar(alterado('cliente', 'barbeiro'), 'x')).rejects.toBeInstanceOf(
      AcessoNaoEncontradoError,
    );
  });
});
