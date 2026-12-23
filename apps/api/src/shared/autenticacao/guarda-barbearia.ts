import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ehUuid } from '../uuid.js';
import { CHAVE_REQUISICAO_CONTA, type DadosContaAutenticada } from './conta-autenticada.js';
import { MENSAGEM_NAO_AUTENTICADO } from './guarda-autenticacao.js';
import { CHAVE_PAPEIS, CHAVE_ROTA_SEM_BARBEARIA } from './marcacoes-barbearia.js';
import type { Papel } from './papel.js';
import { CHAVE_ROTA_PUBLICA } from './publica.js';
import { ResolvedorVinculo, type VinculoResolvido } from './resolvedor-vinculo.js';
import { CHAVE_REQUISICAO_VINCULO } from './vinculo-autenticado.js';

export const CABECALHO_BARBEARIA = 'X-Barbearia';
export const MENSAGEM_BARBEARIA_AUSENTE = `Informe a barbearia no cabeçalho ${CABECALHO_BARBEARIA}.`;
export const MENSAGEM_SEM_ACESSO = 'Você não tem acesso a este recurso.';

/**
 * Segunda guarda global, depois da `GuardaAutenticacao`: nega por padrão. Só `@Publica()` e
 * `@SemBarbearia()` dispensam a barbearia; sem `@Papeis(...)` a resposta é sempre 403. Não abre
 * transação para o resto da requisição: só valida e anota o vínculo.
 */
@Injectable()
export class GuardaBarbearia implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly resolvedor: ResolvedorVinculo,
  ) {}

  async canActivate(contexto: ExecutionContext): Promise<boolean> {
    const alvos = [contexto.getHandler(), contexto.getClass()];
    if (this.reflector.getAllAndOverride<boolean | undefined>(CHAVE_ROTA_PUBLICA, alvos)) {
      return true;
    }
    if (this.reflector.getAllAndOverride<boolean | undefined>(CHAVE_ROTA_SEM_BARBEARIA, alvos)) {
      return true;
    }

    const req = contexto.switchToHttp().getRequest<{
      headers: Record<string, string | string[] | undefined>;
      [CHAVE_REQUISICAO_CONTA]?: DadosContaAutenticada;
      [CHAVE_REQUISICAO_VINCULO]?: VinculoResolvido;
    }>();
    const conta = req[CHAVE_REQUISICAO_CONTA];
    if (!conta) throw new UnauthorizedException(MENSAGEM_NAO_AUTENTICADO);

    const barbeariaId = req.headers[CABECALHO_BARBEARIA.toLowerCase()];
    if (typeof barbeariaId !== 'string' || !ehUuid(barbeariaId)) {
      throw new BadRequestException(MENSAGEM_BARBEARIA_AUSENTE);
    }

    const vinculo = await this.resolvedor.resolver(conta.contaId, barbeariaId);
    const papeis = this.reflector.getAllAndOverride<Papel[] | undefined>(CHAVE_PAPEIS, alvos);
    if (!vinculo || !papeis?.includes(vinculo.papel)) {
      throw new ForbiddenException(MENSAGEM_SEM_ACESSO);
    }
    req[CHAVE_REQUISICAO_VINCULO] = vinculo;
    return true;
  }
}
