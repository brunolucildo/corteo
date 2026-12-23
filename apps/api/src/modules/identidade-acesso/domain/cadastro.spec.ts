import { describe, expect, it } from 'vitest';
import { validarCadastro, type EntradaCadastro } from './cadastro.js';
import { registrarConsentimentos, VERSOES_ATUAIS } from './consentimento.js';
import { DadosCadastroInvalidosError } from './erros.js';

const valida: EntradaCadastro = {
  nome: '  Maria Ficticia ',
  email: ' Maria@Exemplo.Invalid ',
  senha: 'Abcdef1!',
  termosVersao: VERSOES_ATUAIS.termos,
  privacidadeVersao: VERSOES_ATUAIS.privacidade,
};

function errosDe(entrada: EntradaCadastro): Record<string, string> {
  try {
    validarCadastro(entrada);
  } catch (erro) {
    if (erro instanceof DadosCadastroInvalidosError) {
      return Object.fromEntries(erro.erros.map((e) => [e.campo, e.mensagem]));
    }
    throw erro;
  }
  return {};
}

describe('validarCadastro', () => {
  it('normaliza nome e e-mail e mantém a senha intacta', () => {
    expect(validarCadastro(valida)).toEqual({
      nome: 'Maria Ficticia',
      email: 'maria@exemplo.invalid',
      senha: 'Abcdef1!',
    });
  });

  it('reporta todos os campos inválidos de uma vez', () => {
    const erros = errosDe({
      nome: undefined,
      email: 'x',
      senha: 'fraca',
      termosVersao: undefined,
      privacidadeVersao: undefined,
    });
    expect(Object.keys(erros).sort()).toEqual([
      'email',
      'nome',
      'privacidadeVersao',
      'senha',
      'termosVersao',
    ]);
  });

  it('exige o aceite dos dois documentos (R2)', () => {
    expect(errosDe({ ...valida, termosVersao: undefined })).toHaveProperty('termosVersao');
    expect(errosDe({ ...valida, privacidadeVersao: '' })).toHaveProperty('privacidadeVersao');
  });

  it('recusa versão desatualizada do documento', () => {
    const erros = errosDe({ ...valida, termosVersao: '1999-antiga' });
    expect(erros['termosVersao']).toContain('desatualizada');
    expect(erros).not.toHaveProperty('privacidadeVersao');
  });

  it('não ecoa a senha nas mensagens', () => {
    const erros = errosDe({ ...valida, senha: 'SentinelaSenha' });
    expect(JSON.stringify(erros)).not.toContain('SentinelaSenha');
  });
});

describe('registrarConsentimentos', () => {
  it('gera um registro por documento com versão vigente e a data do relógio', () => {
    const agora = new Date('2026-12-22T12:00:00.000Z');
    const registros = registrarConsentimentos(agora);
    expect(registros.map((r) => r.documento).sort()).toEqual(['privacidade', 'termos']);
    for (const r of registros) {
      expect(r.versao).toBe(VERSOES_ATUAIS[r.documento]);
      expect(r.aceitoEm).toEqual(agora);
    }
  });
});
