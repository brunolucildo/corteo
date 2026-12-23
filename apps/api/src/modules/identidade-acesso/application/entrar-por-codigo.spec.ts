import { beforeEach, describe, expect, it } from 'vitest';
import { LimiteMemoria } from '../../../../test/limite-memoria.js';
import { RelogioFixo } from '../../../../test/relogio-fixo.js';
import { PublicadorEventosEmProcesso } from '../../../infrastructure/publicador-eventos-em-processo.js';
import { ConsultarBarbeariaPorCodigo } from '../../../nucleo/barbearia/application/consultar-barbearia-por-codigo.js';
import type { VinculoDeClienteCriado } from '../../../shared/eventos.js';
import { LimiteExcedidoError } from '../../../shared/limite-requisicoes.js';
import type { CadastroVinculoCliente } from '../domain/repositorios.js';
import { EntrarPorCodigo } from './entrar-por-codigo.js';
import { CodigoEntradaAusenteError, VinculoJaExisteError } from './erros.js';

// Dados FICTÍCIOS.
const CONTA = 'conta-ficticia';
const CODIGO = 'ABCD2345';

describe('entrar por código', () => {
  let limite: LimiteMemoria;
  let jaVinculada: boolean;
  let passos: string[];
  let eventos: VinculoDeClienteCriado[];
  let caso: EntrarPorCodigo;

  beforeEach(() => {
    limite = new LimiteMemoria();
    jaVinculada = false;
    passos = [];
    eventos = [];
    const vinculos: CadastroVinculoCliente = {
      criar: async () => {
        passos.push('commit');
        return jaVinculada ? undefined : { id: 'vinculo-ficticio' };
      },
    };
    const publicador = new PublicadorEventosEmProcesso();
    publicador.assinar<VinculoDeClienteCriado>('VinculoDeClienteCriado', async (e) => {
      passos.push('evento');
      eventos.push(e);
    });
    const barbearias = new ConsultarBarbeariaPorCodigo({
      buscarAtivaPorCodigo: async (codigo) =>
        codigo === CODIGO
          ? { id: 'barbearia-ficticia', nome: 'Barbearia Ficticia', fusoHorario: 'UTC' }
          : undefined,
    });
    caso = new EntrarPorCodigo(barbearias, vinculos, limite, publicador, new RelogioFixo());
  });

  it('cria o vínculo, publica o evento depois do commit e zera o limite', async () => {
    await expect(caso.executar(CONTA, CODIGO)).resolves.toEqual({
      barbeariaId: 'barbearia-ficticia',
      barbeariaNome: 'Barbearia Ficticia',
      papel: 'cliente',
    });

    expect(passos).toEqual(['commit', 'evento']);
    expect(eventos).toEqual([
      {
        nome: 'VinculoDeClienteCriado',
        vinculoId: 'vinculo-ficticio',
        contaId: CONTA,
        tenantId: 'barbearia-ficticia',
        atorContaId: CONTA,
      },
    ]);
    expect(limite.estados.size).toBe(0);
  });

  it('vínculo existente não zera o limite nem publica: a 6ª tentativa é bloqueada', async () => {
    jaVinculada = true;
    for (let i = 0; i < 5; i += 1) {
      await expect(caso.executar(CONTA, CODIGO)).rejects.toBeInstanceOf(VinculoJaExisteError);
    }

    await expect(caso.executar(CONTA, CODIGO)).rejects.toBeInstanceOf(LimiteExcedidoError);
    expect(eventos).toEqual([]);
  });

  it.each([undefined, ''])('código %j é recusado sem contar tentativa', async (codigo) => {
    await expect(caso.executar(CONTA, codigo)).rejects.toBeInstanceOf(CodigoEntradaAusenteError);
    expect(limite.estados.size).toBe(0);
  });
});
