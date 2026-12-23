import { NotFoundException } from '@nestjs/common';
import { ConflitoDeCampoException } from '../../../../shared/requisicao-invalida.js';
import { FolgaRepetidaError, ProfissionalNaoEncontradoError } from '../../application/erros.js';
import { traduzirErros } from '../erros-http.js';

/**
 * 404 único: profissional ou regra inexistente, de outra barbearia ou de outro profissional são
 * indistinguíveis.
 */
export async function traduzirErrosDeHorario<T>(executar: () => Promise<T>): Promise<T> {
  return traduzirErros(async () => {
    try {
      return await executar();
    } catch (erro) {
      if (erro instanceof ProfissionalNaoEncontradoError) {
        throw new NotFoundException('Registro não encontrado.');
      }
      if (erro instanceof FolgaRepetidaError) {
        const mensagem = 'Já há folga nesta data.';
        throw new ConflitoDeCampoException(mensagem, [{ campo: 'data', mensagem }]);
      }
      throw erro;
    }
  });
}
