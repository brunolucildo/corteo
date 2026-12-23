import type { ClienteDetalhado } from '@corteo/cliente-api';
import { describe, expect, it } from 'vitest';
import {
  alteracoesDoCliente,
  dadosDoFormulario,
  formatarCpf,
  formatarData,
  formatarTelefone,
  validarFormulario,
  valoresIniciais,
} from './dados-cliente';

// Dados FICTÍCIOS.
const cliente: ClienteDetalhado = {
  id: 'c',
  nome: 'Cliente Exemplo',
  telefone: '+5511900000000',
  email: 'cliente@exemplo.invalid',
  cpf: '00000000000',
  dataNascimento: '1990-01-31',
  ativo: true,
  temConta: false,
  criadoEm: '2026-01-01T00:00:00.000Z',
  atualizadoEm: '2026-01-01T00:00:00.000Z',
};

describe('formatação', () => {
  it('formata CPF, telefone e data', () => {
    expect(formatarCpf('00000000000')).toBe('000.000.000-00');
    expect(formatarTelefone('+5511900000000')).toBe('(11) 90000-0000');
    expect(formatarTelefone('+551130000000')).toBe('(11) 3000-0000');
    expect(formatarTelefone('+12025550100')).toBe('+12025550100');
    expect(formatarData('1990-01-31')).toBe('31/01/1990');
  });
});

describe('formulário', () => {
  it('exige o nome', () => {
    expect(validarFormulario({ ...valoresIniciais(null), nome: '  ' }).nome).toBeDefined();
    expect(validarFormulario(valoresIniciais(cliente))).toEqual({});
  });

  it('envia os opcionais vazios como nulos e apara os textos', () => {
    expect(dadosDoFormulario({ ...valoresIniciais(null), nome: ' Cliente Exemplo ' })).toEqual({
      nome: 'Cliente Exemplo',
      telefone: null,
      email: null,
      cpf: null,
      dataNascimento: null,
    });
  });

  it('não envia nada sem mudança, mesmo com o CPF formatado', () => {
    const iniciais = valoresIniciais(cliente);
    expect(alteracoesDoCliente(iniciais, { ...iniciais, nome: `${iniciais.nome} ` })).toEqual({});
  });

  it('envia só o que mudou, limpando com nulo', () => {
    const iniciais = valoresIniciais(cliente);
    expect(alteracoesDoCliente(iniciais, { ...iniciais, nome: 'Outro Exemplo', cpf: '' })).toEqual({
      nome: 'Outro Exemplo',
      cpf: null,
    });
  });
});
