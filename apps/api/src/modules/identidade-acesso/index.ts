// Contrato público do módulo `identidade-acesso` (ADR 0003): outros módulos só importam daqui.
export { IdentidadeAcessoModule } from './identidade-acesso.module.js';
export {
  ContaAutenticada,
  Publica,
  type DadosContaAutenticada,
} from '../../shared/autenticacao/index.js';
export {
  CriarVinculoBarbeiro,
  type PedidoVinculoBarbeiro,
} from './application/criar-vinculo-barbeiro.js';
export { VinculoJaExisteError } from './application/erros.js';
