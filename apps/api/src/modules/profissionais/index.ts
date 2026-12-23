// Contrato público do módulo `profissionais` (ADR 0003): outros módulos só importam daqui.
export {
  ProfissionaisDaBarbearia,
  type ProfissionalResumido,
} from './application/profissionais-da-barbearia.js';
export { ProfissionaisModule } from './profissionais.module.js';
