import type { TransacaoBanco } from '../../../shared/executor-transacional.js';
import type { NovaBarbearia } from '../domain/barbearia.js';

/** Contrato interno de R8 (sem tenant, sem rota pública): o mínimo para a entrada de clientes. */
export interface BarbeariaPorCodigo {
  id: string;
  nome: string;
  fusoHorario: string;
}

/** Leitura pelo papel da aplicação (SELECT em `barbearia`). */
export abstract class LeituraBarbearia {
  /** Só barbearias ativas; `undefined` para inativa e para inexistente. */
  abstract buscarAtivaPorCodigo(codigoEntrada: string): Promise<BarbeariaPorCodigo | undefined>;
}

/** Escrita pelo papel ADMINISTRATIVO: usada apenas pela CLI, nunca pela API. */
export abstract class CadastroBarbearia {
  /** Lança `CodigoEntradaDuplicadoError` quando o código já existe, sem efeito colateral. */
  abstract criar(barbearia: NovaBarbearia): Promise<{ id: string }>;
}

/** Fuso IANA lido na transação do chamador (nunca abre outra conexão dentro de `comBarbearia`). */
export abstract class FusoDaBarbearia {
  abstract ler(tx: TransacaoBanco, barbeariaId: string): Promise<string | undefined>;
}
