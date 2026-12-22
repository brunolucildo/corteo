// Contrato público do módulo `identidade-acesso` (ADR 0003): outros módulos só importam daqui.
export { IdentidadeAcessoModule } from './identidade-acesso.module.js';
export {
  ContaAutenticada,
  Publica,
  type DadosContaAutenticada,
} from '../../shared/autenticacao/index.js';
