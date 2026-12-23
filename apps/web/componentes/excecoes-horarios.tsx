'use client';

import type { MudancaAusencia, MudancaBloqueio, MudancaFolga } from '@corteo/cliente-api';
import { cliente } from '../sessao/cliente';
import { FormularioExcecao, type CampoExcecao, type Valores } from './formulario-excecao';
import { fimParaApi, fimParaCampo, formatarData } from './horarios';
import { SecaoExcecoes } from './secao-excecoes';

const TIPOS = { ferias: 'Férias', ausencia: 'Ausência' } as const;
const AJUDA_SAUDE = 'Não informe dados de saúde.';
const LIMITES_DE_DATA = { min: '2000-01-01', max: '2100-12-31' };

const CAMPOS_FOLGA: CampoExcecao[] = [
  { nome: 'data', rotulo: 'Data da folga', tipo: 'date', ...LIMITES_DE_DATA },
];

const CAMPOS_AUSENCIA: CampoExcecao[] = [
  {
    nome: 'tipo',
    rotulo: 'Tipo',
    tipo: 'select',
    opcoes: Object.entries(TIPOS),
  },
  { nome: 'dataInicio', rotulo: 'Data inicial', tipo: 'date', ...LIMITES_DE_DATA },
  { nome: 'dataFim', rotulo: 'Data final', tipo: 'date', ...LIMITES_DE_DATA },
  {
    nome: 'motivo',
    rotulo: 'Motivo do período',
    tipo: 'text',
    ajuda: `Obrigatório para ausência, opcional para férias. ${AJUDA_SAUDE}`,
    obrigatorio: (valores) => valores['tipo'] === 'ausencia',
  },
];

export const CAMPOS_BLOQUEIO: CampoExcecao[] = [
  { nome: 'data', rotulo: 'Data do bloqueio', tipo: 'date', ...LIMITES_DE_DATA },
  { nome: 'inicio', rotulo: 'Hora inicial', tipo: 'time' },
  {
    nome: 'fim',
    rotulo: 'Hora final',
    tipo: 'time',
    ajuda: '00:00 significa meia-noite, no fim do dia.',
  },
  {
    nome: 'motivo',
    rotulo: 'Motivo do bloqueio (opcional)',
    tipo: 'text',
    ajuda: AJUDA_SAUDE,
    obrigatorio: () => false,
  },
];

function mudancaDeFolga(valores: Valores): MudancaFolga {
  const { data } = valores;
  return data === undefined ? {} : { data };
}

function mudancaDeAusencia(valores: Valores): MudancaAusencia {
  const { tipo, dataInicio, dataFim, motivo } = valores;
  const mudanca: MudancaAusencia = {};
  if (tipo !== undefined) mudanca.tipo = tipo === 'ausencia' ? 'ausencia' : 'ferias';
  if (dataInicio !== undefined) mudanca.dataInicio = dataInicio;
  if (dataFim !== undefined) mudanca.dataFim = dataFim;
  if (motivo !== undefined) mudanca.motivo = motivo || null;
  return mudanca;
}

function mudancaDeBloqueio(valores: Valores): MudancaBloqueio {
  const { data, inicio, fim, motivo } = valores;
  const mudanca: MudancaBloqueio = {};
  if (data !== undefined) mudanca.data = data;
  if (inicio !== undefined) mudanca.inicio = inicio;
  if (fim !== undefined) mudanca.fim = fimParaApi(fim);
  if (motivo !== undefined) mudanca.motivo = motivo || null;
  return mudanca;
}

interface Propriedades {
  barbeariaId: string;
  profissionalId: string;
  aoProibir: () => Promise<void>;
  aoGravar: () => void;
}

export function ExcecoesDeHorario({ barbeariaId, profissionalId, ...acoes }: Propriedades) {
  return (
    <>
      <SecaoExcecoes
        chave="folgas"
        titulo="Folgas"
        vazio={{ atuais: 'Nenhuma folga atual ou futura.', outros: 'Nenhuma folga neste período.' }}
        removido="Folga removida."
        listar={(consulta) => cliente.listarFolgas(barbeariaId, profissionalId, consulta)}
        remover={(regraId) => cliente.removerFolga(barbeariaId, profissionalId, regraId)}
        descrever={(folga) => ({
          principal: formatarData(folga.data),
          alvo: `folga de ${formatarData(folga.data)}`,
        })}
        formulario={(aoCriar) => (
          <FormularioExcecao
            rotulo="Nova folga"
            botao="Adicionar folga"
            sucesso="Folga adicionada."
            campos={CAMPOS_FOLGA}
            enviar={(valores) =>
              cliente.criarFolga(barbeariaId, profissionalId, { data: valores['data'] ?? '' })
            }
            aoSalvar={(aviso, dados) => aoCriar(aviso, dados.agendamentosAfetados)}
            aoProibir={acoes.aoProibir}
          />
        )}
        edicao={(folga, controles) => (
          <FormularioExcecao
            rotulo={`Editar ${controles.alvo}`}
            botao="Salvar alterações"
            sucesso="Folga atualizada."
            campos={CAMPOS_FOLGA}
            inicial={{ data: folga.data }}
            enviar={(valores) =>
              cliente.alterarFolga(barbeariaId, profissionalId, folga.id, mudancaDeFolga(valores))
            }
            aoProibir={acoes.aoProibir}
            {...controles}
          />
        )}
        {...acoes}
      />
      <SecaoExcecoes
        chave="ausencias"
        titulo="Férias e ausências"
        vazio={{
          atuais: 'Nenhum período de férias ou ausência atual ou futuro.',
          outros: 'Nenhum período de férias ou ausência neste período.',
        }}
        removido="Período removido."
        listar={(consulta) => cliente.listarAusencias(barbeariaId, profissionalId, consulta)}
        remover={(regraId) => cliente.removerAusencia(barbeariaId, profissionalId, regraId)}
        descrever={(item) => {
          const periodo = `${formatarData(item.dataInicio)} a ${formatarData(item.dataFim)}`;
          return {
            principal: `${TIPOS[item.tipo]}: ${periodo}`,
            detalhe: item.motivo,
            alvo: `${TIPOS[item.tipo].toLowerCase()} de ${periodo}`,
          };
        }}
        formulario={(aoCriar) => (
          <FormularioExcecao
            rotulo="Novo período de férias ou ausência"
            botao="Adicionar período"
            sucesso="Período adicionado."
            campos={CAMPOS_AUSENCIA}
            enviar={(valores) =>
              cliente.criarAusencia(barbeariaId, profissionalId, {
                tipo: valores['tipo'] === 'ausencia' ? 'ausencia' : 'ferias',
                dataInicio: valores['dataInicio'] ?? '',
                dataFim: valores['dataFim'] ?? '',
                motivo: valores['motivo'] || null,
              })
            }
            aoSalvar={(aviso, dados) => aoCriar(aviso, dados.agendamentosAfetados)}
            aoProibir={acoes.aoProibir}
          />
        )}
        edicao={(item, controles) => (
          <FormularioExcecao
            rotulo={`Editar ${controles.alvo}`}
            botao="Salvar alterações"
            sucesso="Período atualizado."
            campos={CAMPOS_AUSENCIA}
            inicial={{
              tipo: item.tipo,
              dataInicio: item.dataInicio,
              dataFim: item.dataFim,
              motivo: item.motivo ?? '',
            }}
            enviar={(valores) =>
              cliente.alterarAusencia(
                barbeariaId,
                profissionalId,
                item.id,
                mudancaDeAusencia(valores),
              )
            }
            aoProibir={acoes.aoProibir}
            {...controles}
          />
        )}
        {...acoes}
      />
      <SecaoExcecoes
        chave="bloqueios"
        titulo="Bloqueios"
        vazio={{
          atuais: 'Nenhum bloqueio atual ou futuro.',
          outros: 'Nenhum bloqueio neste período.',
        }}
        removido="Bloqueio removido."
        listar={(consulta) => cliente.listarBloqueios(barbeariaId, profissionalId, consulta)}
        remover={(regraId) => cliente.removerBloqueio(barbeariaId, profissionalId, regraId)}
        descrever={(item) => {
          const quando = `${formatarData(item.data)}, ${item.inicio} às ${item.fim}`;
          return { principal: quando, detalhe: item.motivo, alvo: `bloqueio de ${quando}` };
        }}
        formulario={(aoCriar) => (
          <FormularioExcecao
            rotulo="Novo bloqueio"
            botao="Adicionar bloqueio"
            sucesso="Bloqueio adicionado."
            campos={CAMPOS_BLOQUEIO}
            enviar={(valores) =>
              cliente.criarBloqueio(barbeariaId, profissionalId, {
                data: valores['data'] ?? '',
                inicio: valores['inicio'] ?? '',
                fim: fimParaApi(valores['fim'] ?? ''),
                motivo: valores['motivo'] || null,
              })
            }
            aoSalvar={(aviso, dados) => aoCriar(aviso, dados.agendamentosAfetados)}
            aoProibir={acoes.aoProibir}
          />
        )}
        edicao={(item, controles) => (
          <FormularioExcecao
            rotulo={`Editar ${controles.alvo}`}
            botao="Salvar alterações"
            sucesso="Bloqueio atualizado."
            campos={CAMPOS_BLOQUEIO}
            inicial={{
              data: item.data,
              inicio: item.inicio,
              fim: fimParaCampo(item.fim),
              motivo: item.motivo ?? '',
            }}
            enviar={(valores) =>
              cliente.alterarBloqueio(
                barbeariaId,
                profissionalId,
                item.id,
                mudancaDeBloqueio(valores),
              )
            }
            aoProibir={acoes.aoProibir}
            {...controles}
          />
        )}
        {...acoes}
      />
    </>
  );
}
