// Contrato público do módulo `profissionais` (ADR 0003): outros módulos só importam daqui.
export {
  ProfissionaisDaBarbearia,
  type DiaDeHorarios,
  type ProfissionalResumido,
} from './application/profissionais-da-barbearia.js';
export { intervaloCabeNasJanelas } from './domain/horarios/disponibilidade.js';
export { somarDias } from './domain/horarios/horario.js';
export { ProfissionaisModule } from './profissionais.module.js';
