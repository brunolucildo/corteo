// Esquema Drizzle. Tabelas de negócio entram a partir da spec 0006; use `./tenant.ts` nelas.
// Tabelas com tenant_id e RLS: vinculo e auditoria (spec 0005); categoria_servico e servico (spec 0006);
// profissional e profissional_servico (spec 0007); jornada_faixa, jornada_intervalo, folga, ausencia e
// bloqueio (spec 0008); cliente (spec 0009); agendamento, agendamento_item e
// agendamento_historico_status e evento_dominio (spec 0011).
// Tabelas GLOBAIS (sem tenant_id, fora da RLS, ADR 0005): barbearia, conta, consentimento, sessao, sessao_refresh, limite_tentativa, redefinicao_senha.
export { barbearia } from './barbearia.js';
export { conta } from './conta.js';
export { consentimento } from './consentimento.js';
export { sessao } from './sessao.js';
export { sessaoRefresh } from './sessao-refresh.js';
export { limiteTentativa } from './limite-tentativa.js';
export { redefinicaoSenha } from './redefinicao-senha.js';
export { vinculo } from './vinculo.js';
export { auditoria } from './auditoria.js';
export { categoriaServico } from './categoria-servico.js';
export { servico } from './servico.js';
export { profissional } from './profissional.js';
export { profissionalServico } from './profissional-servico.js';
export { jornadaFaixa, jornadaIntervalo, folga, ausencia, bloqueio } from './horario.js';
export { cliente } from './cliente.js';
export { agendamento, agendamentoItem, agendamentoHistoricoStatus } from './agendamento.js';
export { eventoDominio } from './evento-dominio.js';
export { colunaTenantId, indicePorTenant } from './tenant.js';
