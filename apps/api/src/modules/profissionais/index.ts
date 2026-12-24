// Contrato público do módulo `profissionais` (ADR 0003): outros módulos só importam daqui.
export {
  ProfissionaisDaBarbearia,
  type DiaDeHorarios,
  type ProfissionalResumido,
} from './application/profissionais-da-barbearia.js';
export {
  AgendaDosProfissionais,
  type DiaDaAgenda,
  type ProfissionalDaAgenda,
  type TipoDeIndisponivel,
} from './application/agenda-dos-profissionais.js';
export { AgendamentosAfetados, type AgendamentoAfetado } from './application/horarios/afetados.js';
export { intervaloCabeNasJanelas } from './domain/horarios/disponibilidade.js';
export { diaDaSemana, somarDias } from './domain/horarios/horario.js';
export { ProfissionaisModule } from './profissionais.module.js';
