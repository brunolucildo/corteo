import { gerarCodigoEntrada, normalizarCodigoEntrada } from './codigo-entrada.js';
import { NomeBarbeariaInvalidoError } from './erros.js';
import { validarFusoHorario } from './fuso-horario.js';

/** Barbearia como o domínio a enxerga: sem PII de pessoas. Inativa não aceita vínculos nem requisições. */
export interface NovaBarbearia {
  nome: string;
  codigoEntrada: string;
  fusoHorario: string;
  ativa: boolean;
}

export interface DadosNovaBarbearia {
  nome: string;
  fusoHorario: string;
  /** Opcional: sem ele, o código é gerado. */
  codigoEntrada?: string;
}

export function novaBarbearia(dados: DadosNovaBarbearia): NovaBarbearia {
  const nome = dados.nome.trim();
  if (nome.length === 0) throw new NomeBarbeariaInvalidoError();
  return {
    nome,
    fusoHorario: validarFusoHorario(dados.fusoHorario),
    codigoEntrada:
      dados.codigoEntrada === undefined
        ? gerarCodigoEntrada()
        : normalizarCodigoEntrada(dados.codigoEntrada),
    ativa: true,
  };
}
