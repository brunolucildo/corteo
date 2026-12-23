import { describe, expect, it } from 'vitest';
import { violaRestricaoDeExclusao, violaRestricaoUnica } from './erro-postgres.js';

describe('violaRestricaoDeExclusao', () => {
  const doBanco = { code: '23P01', constraint: 'agendamento_sem_sobreposicao' };

  it('reconhece o 23P01 da restrição, mesmo embrulhado em cause', () => {
    const erro = new Error('Failed query', { cause: doBanco });
    expect(violaRestricaoDeExclusao(erro, 'agendamento_sem_sobreposicao')).toBe(true);
  });

  it('não confunde outra restrição nem outro código', () => {
    expect(violaRestricaoDeExclusao(doBanco, 'outra')).toBe(false);
    expect(violaRestricaoUnica(doBanco, 'agendamento_sem_sobreposicao')).toBe(false);
  });
});
