// Dublês em memória dos repositórios de identidade, só para testes `*.app.spec.ts` (sem Docker).
import { randomUUID } from 'node:crypto';
import type { NovoConsentimento } from '../src/modules/identidade-acesso/domain/consentimento.js';
import {
  EmailJaCadastradoError,
  SenhaAlteradaError,
} from '../src/modules/identidade-acesso/domain/erros.js';
import {
  redefinicaoUtilizavel,
  type NovaRedefinicao,
  type RedefinicaoRegistrada,
} from '../src/modules/identidade-acesso/domain/redefinicao-senha.js';
import {
  RepositorioConta,
  RepositorioRedefinicaoSenha,
  RepositorioSessao,
  type ContaPersistida,
  type NovaConta,
  type ResultadoRedefinicao,
  type ResultadoRotacao,
} from '../src/modules/identidade-acesso/domain/repositorios.js';
import {
  decidirRenovacao,
  sessaoAtiva,
  type NovaSessao,
  type RefreshRegistrado,
  type Sessao,
} from '../src/modules/identidade-acesso/domain/sessao.js';

export class RepositorioContaMemoria extends RepositorioConta {
  readonly contas = new Map<string, ContaPersistida>();
  readonly consentimentos: Array<NovoConsentimento & { contaId: string }> = [];

  criarComConsentimentos(
    nova: NovaConta,
    consentimentos: readonly NovoConsentimento[],
  ): Promise<{ id: string }> {
    if ([...this.contas.values()].some((c) => c.email === nova.email)) {
      return Promise.reject(new EmailJaCadastradoError());
    }
    const id = randomUUID();
    this.contas.set(id, { id, ...nova });
    for (const c of consentimentos) this.consentimentos.push({ ...c, contaId: id });
    return Promise.resolve({ id });
  }

  buscarPorEmail(email: string): Promise<ContaPersistida | undefined> {
    return Promise.resolve([...this.contas.values()].find((c) => c.email === email));
  }

  buscarPorId(id: string): Promise<ContaPersistida | undefined> {
    return Promise.resolve(this.contas.get(id));
  }
}

export class RepositorioSessaoMemoria extends RepositorioSessao {
  readonly sessoes = new Map<string, Sessao>();
  readonly refreshes = new Map<string, RefreshRegistrado>();

  /** Com `contas`, espelha a conferência de `senha_hash` sob trava do repositório Postgres. */
  constructor(private readonly contas?: RepositorioContaMemoria) {
    super();
  }

  abrir(
    nova: NovaSessao,
    refreshHash: string,
    agora: Date,
    senhaHashVerificado: string,
  ): Promise<{ id: string }> {
    const dono = this.contas?.contas.get(nova.contaId);
    if (this.contas && (!dono || dono.senhaHash !== senhaHashVerificado)) {
      return Promise.reject(new SenhaAlteradaError());
    }
    const id = randomUUID();
    this.sessoes.set(id, { id, ...nova, encerradaEm: null });
    this.refreshes.set(refreshHash, {
      hash: refreshHash,
      sessaoId: id,
      emitidoEm: agora,
      usadoEm: null,
    });
    return Promise.resolve({ id });
  }

  buscarPorId(sessaoId: string, contaId: string): Promise<Sessao | undefined> {
    const s = this.sessoes.get(sessaoId);
    return Promise.resolve(s && s.contaId === contaId ? { ...s } : undefined);
  }

  rotacionar(hash: string, novoHash: string, agora: Date): Promise<ResultadoRotacao> {
    const refresh = this.refreshes.get(hash);
    const sessao = refresh && this.sessoes.get(refresh.sessaoId);
    if (!refresh || !sessao) return Promise.resolve({ tipo: 'recusado' });
    const decisao = decidirRenovacao(sessao, refresh, agora);
    if (decisao === 'recusar') return Promise.resolve({ tipo: 'recusado' });
    if (decisao === 'reuso') {
      sessao.encerradaEm = agora;
      return Promise.resolve({ tipo: 'reuso' });
    }
    refresh.usadoEm = agora;
    this.refreshes.set(novoHash, {
      hash: novoHash,
      sessaoId: sessao.id,
      emitidoEm: agora,
      usadoEm: null,
    });
    return Promise.resolve({
      tipo: 'renovado',
      contaId: sessao.contaId,
      sessaoId: sessao.id,
      expiraEm: sessao.expiraEm,
    });
  }

  listarAtivas(contaId: string, agora: Date): Promise<Sessao[]> {
    return Promise.resolve(
      [...this.sessoes.values()]
        .filter((s) => s.contaId === contaId && sessaoAtiva(s, agora))
        .sort((a, b) => b.criadaEm.getTime() - a.criadaEm.getTime())
        .map((s) => ({ ...s })),
    );
  }

  encerrar(sessaoId: string, contaId: string, agora: Date): Promise<'encerrada' | 'inexistente'> {
    const s = this.sessoes.get(sessaoId);
    if (!s || s.contaId !== contaId) return Promise.resolve('inexistente');
    s.encerradaEm ??= agora;
    return Promise.resolve('encerrada');
  }

  encerrarPorRefresh(hash: string, agora: Date): Promise<void> {
    const sessao = this.sessoes.get(this.refreshes.get(hash)?.sessaoId ?? '');
    if (sessao) sessao.encerradaEm ??= agora;
    return Promise.resolve();
  }
}

/** Redefinição em memória (espelha a transação do repositório Postgres; sem concorrência real). */
export class RepositorioRedefinicaoSenhaMemoria extends RepositorioRedefinicaoSenha {
  readonly registros = new Map<string, RedefinicaoRegistrada>();

  constructor(
    private readonly contas: RepositorioContaMemoria,
    private readonly sessoes: RepositorioSessaoMemoria,
  ) {
    super();
  }

  emitir(nova: NovaRedefinicao, agora: Date): Promise<void> {
    for (const r of this.registros.values()) {
      if (r.contaId === nova.contaId && r.usadoEm === null && r.invalidadaEm === null) {
        r.invalidadaEm = agora;
      }
    }
    this.registros.set(nova.tokenHash, { ...nova, usadoEm: null, invalidadaEm: null });
    return Promise.resolve();
  }

  tokenUtilizavel(tokenHash: string, agora: Date): Promise<boolean> {
    const r = this.registros.get(tokenHash);
    return Promise.resolve(r !== undefined && redefinicaoUtilizavel(r, agora));
  }

  redefinir(tokenHash: string, novaSenhaHash: string, agora: Date): Promise<ResultadoRedefinicao> {
    const r = this.registros.get(tokenHash);
    const dono = r && this.contas.contas.get(r.contaId);
    if (!r || !dono || !redefinicaoUtilizavel(r, agora))
      return Promise.resolve({ tipo: 'recusada' });
    r.usadoEm = agora;
    dono.senhaHash = novaSenhaHash;
    for (const s of this.sessoes.sessoes.values()) {
      if (s.contaId === dono.id) s.encerradaEm ??= agora;
    }
    return Promise.resolve({ tipo: 'redefinida', contaId: dono.id, email: dono.email });
  }
}
