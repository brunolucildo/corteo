'use client';

import type { AgendamentoNoAviso, Profissional } from '@corteo/cliente-api';
import { useState } from 'react';
import { cliente } from '../../sessao/cliente';
import { Dialogo } from '../dialogo';
import { CAMPOS_BLOQUEIO } from '../excecoes-horarios';
import { FormularioExcecao, type CampoExcecao } from '../formulario-excecao';
import { fimParaApi } from '../horarios';

interface Propriedades {
  barbeariaId: string;
  profissionais: Profissional[];
  padrao: { data: string; profissionalId: string };
  aoFechar: () => void;
  aoBloquear: (aviso: string, afetados: AgendamentoNoAviso[]) => void;
  aoProibir: () => Promise<void>;
}

/** Atalho do bloqueio da 0008 (R9); o aviso dos agendamentos cobertos aparece na agenda (R15). */
export function BloquearPeriodo(propriedades: Propriedades) {
  const { barbeariaId, profissionais, padrao, aoFechar, aoBloquear, aoProibir } = propriedades;
  const [sujo, setSujo] = useState(false);
  const campos: CampoExcecao[] = [
    {
      nome: 'profissionalId',
      rotulo: 'Profissional',
      tipo: 'select',
      opcoes: profissionais.filter((p) => p.ativo).map((p) => [p.id, p.nomeExibicao]),
    },
    ...CAMPOS_BLOQUEIO,
  ];
  return (
    <Dialogo titulo="Bloquear período" sujo={sujo} aoFechar={aoFechar}>
      <FormularioExcecao
        rotulo="Novo bloqueio"
        botao="Adicionar bloqueio"
        sucesso="Bloqueio adicionado."
        campos={campos}
        padrao={padrao}
        aoMudarSujo={setSujo}
        enviar={(valores) =>
          cliente.criarBloqueio(barbeariaId, valores['profissionalId'] ?? '', {
            data: valores['data'] ?? '',
            inicio: valores['inicio'] ?? '',
            fim: fimParaApi(valores['fim'] ?? ''),
            motivo: valores['motivo'] || null,
          })
        }
        aoSalvar={(aviso, dados) => aoBloquear(aviso, dados.agendamentosAfetados)}
        aoCancelar={aoFechar}
        aoProibir={aoProibir}
      />
    </Dialogo>
  );
}
