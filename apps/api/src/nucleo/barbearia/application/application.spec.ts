import { describe, expect, it, vi } from 'vitest';
import type { NovaBarbearia } from '../domain/barbearia.js';
import { FusoHorarioInvalidoError } from '../domain/erros.js';
import { ConsultarBarbeariaPorCodigo } from './consultar-barbearia-por-codigo.js';
import { CriarBarbearia, MAXIMO_TENTATIVAS_CODIGO } from './criar-barbearia.js';
import {
  BarbeariaNaoEncontradaError,
  CodigoEntradaDuplicadoError,
  GeracaoDeCodigoEsgotadaError,
} from './erros.js';
import { CadastroBarbearia, LeituraBarbearia } from './portas.js';

class CadastroEmMemoria extends CadastroBarbearia {
  readonly gravadas: NovaBarbearia[] = [];
  criar(barbearia: NovaBarbearia): Promise<{ id: string }> {
    if (this.gravadas.some((b) => b.codigoEntrada === barbearia.codigoEntrada)) {
      return Promise.reject(new CodigoEntradaDuplicadoError());
    }
    this.gravadas.push(barbearia);
    return Promise.resolve({ id: `id-${this.gravadas.length}` });
  }
}

describe('ConsultarBarbeariaPorCodigo', () => {
  const leitura = (resultado: Awaited<ReturnType<LeituraBarbearia['buscarAtivaPorCodigo']>>) =>
    ({ buscarAtivaPorCodigo: vi.fn().mockResolvedValue(resultado) }) as unknown as LeituraBarbearia;

  it('devolve id, nome e fuso da barbearia ativa, normalizando o código', async () => {
    const l = leitura({ id: 'b1', nome: 'Fictícia', fusoHorario: 'UTC' });
    const r = await new ConsultarBarbeariaPorCodigo(l).executar(' abcd2345 ');
    expect(r).toEqual({ id: 'b1', nome: 'Fictícia', fusoHorario: 'UTC' });
    expect(l.buscarAtivaPorCodigo).toHaveBeenCalledWith('ABCD2345');
  });

  it('inexistente/inativa (leitura sem resultado) e código malformado dão o mesmo erro', async () => {
    const caso = new ConsultarBarbeariaPorCodigo(leitura(undefined));
    await expect(caso.executar('ABCD2345')).rejects.toBeInstanceOf(BarbeariaNaoEncontradaError);
    await expect(caso.executar('lixo')).rejects.toBeInstanceOf(BarbeariaNaoEncontradaError);
  });
});

describe('CriarBarbearia', () => {
  it('cria com código gerado e o devolve', async () => {
    const cadastro = new CadastroEmMemoria();
    const r = await new CriarBarbearia(cadastro).executar({ nome: 'X', fusoHorario: 'UTC' });
    expect(r.codigoEntrada).toMatch(/^[2-9A-HJKMNP-Z]{8}$/);
    expect(cadastro.gravadas).toHaveLength(1);
  });

  it('código informado duplicado é recusado sem nova tentativa', async () => {
    const cadastro = new CadastroEmMemoria();
    const caso = new CriarBarbearia(cadastro);
    await caso.executar({ nome: 'X', fusoHorario: 'UTC', codigoEntrada: 'ABCD2345' });
    await expect(
      caso.executar({ nome: 'Y', fusoHorario: 'UTC', codigoEntrada: 'abcd2345' }),
    ).rejects.toBeInstanceOf(CodigoEntradaDuplicadoError);
    expect(cadastro.gravadas).toHaveLength(1);
  });

  it('colisão de código gerado: sorteia de novo e conclui', async () => {
    const cadastro = new CadastroEmMemoria();
    await cadastro.criar({ nome: 'A', fusoHorario: 'UTC', ativa: true, codigoEntrada: 'AAAAAAAA' });
    const sorteios = ['AAAAAAAA', 'AAAAAAAA', 'BBBBBBBB'];
    const r = await new CriarBarbearia(cadastro, () => sorteios.shift() ?? 'ZZZZZZZZ').executar({
      nome: 'B',
      fusoHorario: 'UTC',
    });
    expect(r.codigoEntrada).toBe('BBBBBBBB');
  });

  it('desiste depois de poucas colisões seguidas', async () => {
    const cadastro = new CadastroEmMemoria();
    await cadastro.criar({ nome: 'A', fusoHorario: 'UTC', ativa: true, codigoEntrada: 'AAAAAAAA' });
    let chamadas = 0;
    const caso = new CriarBarbearia(cadastro, () => {
      chamadas += 1;
      return 'AAAAAAAA';
    });
    await expect(caso.executar({ nome: 'B', fusoHorario: 'UTC' })).rejects.toBeInstanceOf(
      GeracaoDeCodigoEsgotadaError,
    );
    expect(chamadas).toBe(MAXIMO_TENTATIVAS_CODIGO);
  });

  it('fuso inválido falha antes de tocar o cadastro', async () => {
    const cadastro = new CadastroEmMemoria();
    await expect(
      new CriarBarbearia(cadastro).executar({ nome: 'X', fusoHorario: 'Marte/Olympus' }),
    ).rejects.toBeInstanceOf(FusoHorarioInvalidoError);
    expect(cadastro.gravadas).toHaveLength(0);
  });
});
