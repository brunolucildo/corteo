// Contrato público do módulo `servicos` (ADR 0003): outros módulos só importam daqui.
export {
  ServicosDaBarbearia,
  type ServicoParaAgendar,
  type ServicoParaConsulta,
  type ServicoResumido,
} from './application/servicos-da-barbearia.js';
export { ServicosModule } from './servicos.module.js';
