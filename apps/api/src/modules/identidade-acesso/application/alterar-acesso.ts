import type { PublicadorEventos, VinculoDeClienteCriado } from '../../../shared/eventos.js';
import type { Relogio } from '../../../shared/relogio.js';
import { ehUuid } from '../../../shared/uuid.js';
import type { MudancaAcesso } from '../domain/acessos.js';
import type { Acesso, AlteracaoAcesso } from '../domain/repositorios.js';
import {
  AcessoNaoEncontradoError,
  AtorSemPermissaoError,
  UltimoAdministradorError,
} from './erros.js';

export interface EntradaAlteracaoAcesso {
  /** Do vínculo validado pela guarda e do token, nunca do corpo. */
  barbeariaId: string;
  ator: { vinculoId: string; contaId: string };
  alvoId: string;
  mudanca: MudancaAcesso;
}

export class AlterarAcesso {
  constructor(
    private readonly acessos: AlteracaoAcesso,
    private readonly eventos: PublicadorEventos,
    private readonly relogio: Relogio,
  ) {}

  async executar(entrada: EntradaAlteracaoAcesso): Promise<Acesso> {
    if (!ehUuid(entrada.alvoId)) throw new AcessoNaoEncontradoError();
    const barbeariaId = entrada.barbeariaId.toLowerCase();
    const resultado = await this.acessos.alterar({
      ...entrada,
      barbeariaId,
      alvoId: entrada.alvoId.toLowerCase(),
      agora: this.relogio.agora(),
    });
    switch (resultado.tipo) {
      case 'ator_sem_permissao':
        throw new AtorSemPermissaoError();
      case 'alvo_inexistente':
        throw new AcessoNaoEncontradoError();
      case 'ultimo_administrador':
        throw new UltimoAdministradorError();
      case 'sem_mudanca':
        return resultado.acesso;
      case 'alterado': {
        const { acesso, contaId, papelAnterior } = resultado;
        if (acesso.papel === 'cliente' && papelAnterior !== 'cliente') {
          await this.eventos.publicar<VinculoDeClienteCriado>({
            nome: 'VinculoDeClienteCriado',
            vinculoId: acesso.id,
            contaId,
            tenantId: barbeariaId,
            atorContaId: entrada.ator.contaId,
          });
        }
        return acesso;
      }
    }
  }
}
