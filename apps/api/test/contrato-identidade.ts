// Auxiliar dos testes de integração do módulo `profissionais` (spec 0007, fatias 4 a 6). Dados FICTÍCIOS.
// Fica em `test/` (fora de `src/modules`), por isso pode montar as implementações reais de identidade-acesso
// e entregá-las aos casos de uso de `profissionais` pelos tipos dos contratos públicos (ADR 0003).
import type { ExecutorTransacional } from '../src/shared/executor-transacional.js';
import type { LimiteRequisicoes } from '../src/shared/limite-requisicoes.js';
import type { Relogio } from '../src/shared/relogio.js';
import { LimiteRequisicoesPostgres } from '../src/infrastructure/limite-requisicoes-postgres.js';
import { DesativarVinculoBarbeiro } from '../src/modules/identidade-acesso/application/desativar-vinculo-barbeiro.js';
import { GarantirVinculoBarbeiro } from '../src/modules/identidade-acesso/application/garantir-vinculo-barbeiro.js';
import { LocalizarContaPorEmail } from '../src/modules/identidade-acesso/application/localizar-conta-por-email.js';
import { RepositorioContaPostgres } from '../src/modules/identidade-acesso/infrastructure/repositorio-conta-postgres.js';
import { VinculoDoBarbeiroPostgres } from '../src/modules/identidade-acesso/infrastructure/repositorio-vinculo-postgres.js';

export const SEGREDO_LIMITE_TESTE = 'segredo-ficticio-de-teste-do-limite-com-mais-de-32-bytes';

export interface ContratosDeIdentidade {
  localizarConta: LocalizarContaPorEmail;
  garantirVinculo: GarantirVinculoBarbeiro;
  desativarVinculo: DesativarVinculoBarbeiro;
  limite: LimiteRequisicoes;
}

/** Monta os contratos de identidade com o banco real (papel da aplicação) e o relógio dado. */
export function contratosDeIdentidade(
  executor: ExecutorTransacional,
  relogio: Relogio,
): ContratosDeIdentidade {
  const limite = new LimiteRequisicoesPostgres(executor, SEGREDO_LIMITE_TESTE);
  return {
    limite,
    localizarConta: new LocalizarContaPorEmail(
      new RepositorioContaPostgres(executor),
      limite,
      relogio,
    ),
    garantirVinculo: new GarantirVinculoBarbeiro(new VinculoDoBarbeiroPostgres(), relogio),
    desativarVinculo: new DesativarVinculoBarbeiro(new VinculoDoBarbeiroPostgres(), relogio),
  };
}
