// Contrato público do módulo `clientes` (ADR 0003): outros módulos só importam daqui.
export {
  ClientesDaBarbearia,
  type ClienteParaAgenda,
} from './application/clientes-da-barbearia.js';
export { ClientesModule } from './clientes.module.js';
