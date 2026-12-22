import {
  Injectable,
  UnauthorizedException,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { CHAVE_REQUISICAO_CONTA, type DadosContaAutenticada } from './conta-autenticada.js';
import { CHAVE_ROTA_PUBLICA } from './publica.js';
import { VerificadorAcesso } from './verificador-acesso.js';

const ESQUEMA = /^Bearer ([A-Za-z0-9._-]+)$/;

export const MENSAGEM_NAO_AUTENTICADO = 'Autenticação necessária.';

/** Guarda global: nega por padrão; só `@Publica()` dispensa o token de acesso. */
@Injectable()
export class GuardaAutenticacao implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly verificador: VerificadorAcesso,
  ) {}

  async canActivate(contexto: ExecutionContext): Promise<boolean> {
    const publica = this.reflector.getAllAndOverride<boolean | undefined>(CHAVE_ROTA_PUBLICA, [
      contexto.getHandler(),
      contexto.getClass(),
    ]);
    if (publica) return true;

    const req = contexto.switchToHttp().getRequest<{
      headers: Record<string, string | string[] | undefined>;
      [CHAVE_REQUISICAO_CONTA]?: DadosContaAutenticada;
    }>();
    const cabecalho = req.headers['authorization'];
    const token = typeof cabecalho === 'string' ? ESQUEMA.exec(cabecalho)?.[1] : undefined;
    const conta = token ? await this.verificador.verificar(token) : undefined;
    if (!conta) throw new UnauthorizedException(MENSAGEM_NAO_AUTENTICADO);
    req[CHAVE_REQUISICAO_CONTA] = conta;
    return true;
  }
}
