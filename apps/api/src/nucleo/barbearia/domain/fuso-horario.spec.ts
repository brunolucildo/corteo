import { describe, expect, it } from 'vitest';
import { FusoHorarioInvalidoError } from './erros.js';
import { validarFusoHorario } from './fuso-horario.js';

describe('fuso horário IANA', () => {
  it.each([
    'America/Sao_Paulo',
    'America/Manaus',
    'America/Noronha',
    'America/Argentina/Buenos_Aires',
    'Europe/Lisbon',
    'Asia/Tokyo',
    'UTC',
  ])('aceita %s', (fuso) => {
    expect(validarFusoHorario(fuso)).toBe(fuso);
  });

  it('remove espaços das pontas', () => {
    expect(validarFusoHorario(' America/Sao_Paulo ')).toBe('America/Sao_Paulo');
  });

  it.each([
    ['inexistente', 'Marte/Olympus'],
    ['sem região', 'Sao_Paulo'],
    ['vazio', ''],
    ['só espaços', '   '],
    ['deslocamento', '+03:00'],
    ['sigla', 'BRT'],
    ['caixa errada', 'america/sao_paulo'],
    ['caixa alta', 'AMERICA/SAO_PAULO'],
    ['caixa alta no fim', 'America/SAO_PAULO'],
    ['com injeção', "America/Sao_Paulo'; drop table barbearia; --"],
  ])('recusa fuso %s', (_nome, fuso) => {
    expect(() => validarFusoHorario(fuso)).toThrow(FusoHorarioInvalidoError);
  });
});
