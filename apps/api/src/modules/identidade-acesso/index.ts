// Contrato público do módulo `identidade-acesso` (ADR 0003): outros módulos só importam daqui.
export { IdentidadeAcessoModule } from './identidade-acesso.module.js';
export {
  ContaAutenticada,
  Publica,
  type DadosContaAutenticada,
} from '../../shared/autenticacao/index.js';
export { DesativarVinculoBarbeiro } from './application/desativar-vinculo-barbeiro.js';
export {
  GarantirVinculoBarbeiro,
  type PedidoVinculoBarbeiro,
  type ResultadoGarantiaVinculo,
} from './application/garantir-vinculo-barbeiro.js';
export {
  LocalizarContaPorEmail,
  type ContaLocalizada,
} from './application/localizar-conta-por-email.js';
export { ConsultarNomeDaConta } from './application/consultar-nome-da-conta.js';
