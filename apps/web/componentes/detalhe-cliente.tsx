'use client';

import type { Vinculo } from '@corteo/cliente-api';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { cliente as api } from '../sessao/cliente';
import { Ativacao } from './ativacao';
import { ClienteNaoEncontrado } from './cliente-nao-encontrado';
import {
  ADVERTENCIA_DESATIVAR,
  formatarCpf,
  formatarData,
  formatarTelefone,
} from './dados-cliente';
import { Carregando, ErroDeCarga } from './estados-carga';
import { GuardaAdministrador, useRevalidarVinculo } from './guarda-administrador';
import { HistoricoAgendamentos } from './historico-agendamentos';
import { mensagemDaLinha } from './mensagem-erro';
import { useCarga } from './usar-carga';

const NAO_INFORMADO = 'Não informado';

function Conteudo({ barbearia, id }: { barbearia: Vinculo; id: string }) {
  const { barbeariaId } = barbearia;
  const revalidar = useRevalidarVinculo(barbeariaId);
  const motivo = useSearchParams().get('aviso');
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    if (motivo === 'alterado') setAviso('Cliente atualizado.');
  }, [motivo]);

  const buscar = useCallback(() => api.consultarCliente(barbeariaId, id), [barbeariaId, id]);
  const { carga, carregar, alterarDados } = useCarga(buscar, revalidar);

  if (carga.tipo === 'carregando') return <Carregando texto="Carregando o cliente…" />;
  if (carga.tipo === 'erro') {
    return carga.erro.tipo === 'nao_encontrado' ? (
      <ClienteNaoEncontrado />
    ) : (
      <ErroDeCarga titulo="Não foi possível carregar o cliente" aoRepetir={() => void carregar()} />
    );
  }

  const dados = carga.dados;

  async function alternar(ativo: boolean) {
    setOcupado(true);
    setAviso(null);
    setErro(null);
    const resultado = await api.alterarCliente(barbeariaId, id, { ativo });
    if (resultado.ok) {
      const novo = resultado.dados;
      // A resposta da alteração vem mascarada: o detalhe só atualiza o estado.
      alterarDados((atual) => ({ ...atual, ativo: novo.ativo, atualizadoEm: novo.atualizadoEm }));
      setAviso(`Cliente ${novo.nome} ${novo.ativo ? 'ativado' : 'desativado'}.`);
    } else if (resultado.erro.tipo === 'nao_encontrado') {
      await carregar();
    } else if (resultado.erro.tipo !== 'nao_autenticado') {
      setErro(mensagemDaLinha(resultado.erro));
      if (resultado.erro.tipo === 'proibido') await revalidar();
    }
    setOcupado(false);
  }

  const linhas = [
    ['Estado', dados.ativo ? 'Ativo' : 'Inativo'],
    ['Telefone', dados.telefone ? formatarTelefone(dados.telefone) : NAO_INFORMADO],
    ['E-mail', dados.email ?? NAO_INFORMADO],
    ['CPF', dados.cpf ? formatarCpf(dados.cpf) : NAO_INFORMADO],
    [
      'Data de nascimento',
      dados.dataNascimento ? formatarData(dados.dataNascimento) : NAO_INFORMADO,
    ],
    ['Conta de acesso', dados.temConta ? 'Com conta' : 'Sem conta'],
  ];

  return (
    <>
      <div role="status" aria-live="polite" className={aviso ? 'aviso' : 'aviso-vazio'}>
        {aviso}
      </div>
      <div className="cartao">
        <h2>{dados.nome}</h2>
        <dl className="componentes detalhe-cliente">
          {linhas.map(([rotulo, valor]) => (
            <div key={rotulo} className="componente">
              <dt>{rotulo}</dt>
              <dd>{valor}</dd>
            </div>
          ))}
        </dl>
        <div className="acoes">
          <Link href={`/area/clientes/${id}/editar`} aria-label={`Editar cliente ${dados.nome}`}>
            Editar
          </Link>
          <Ativacao
            ativo={dados.ativo}
            ocupado={ocupado}
            alvo={`cliente ${dados.nome}`}
            advertencia={ADVERTENCIA_DESATIVAR}
            aoAlternar={alternar}
          />
        </div>
        {erro && (
          <p role="alert" className="erro-campo">
            {erro}
          </p>
        )}
      </div>
      <HistoricoAgendamentos
        barbeariaId={barbeariaId}
        filtro={{ clienteId: id }}
        aoProibir={revalidar}
      />
      <p>
        <Link href="/area/clientes">Voltar para Clientes</Link>
      </p>
    </>
  );
}

export function DetalheCliente({ id }: { id: string }) {
  return (
    <GuardaAdministrador titulo="Cliente" recurso="o cadastro de clientes">
      {(barbearia) => <Conteudo key={id} barbearia={barbearia} id={id} />}
    </GuardaAdministrador>
  );
}
