'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import { urlDaLista, type EstadoFiltro, type Filtros } from './filtros';

interface Propriedades {
  rotulo: string;
  caminho: string;
  filtros: Filtros;
  estados: Record<EstadoFiltro, string>;
  /** Mostra o filtro por categoria quando informado. */
  categorias?: { id: string; nome: string }[];
  /** Mostra o filtro por serviço quando informado. */
  servicos?: { id: string; nome: string }[];
  rotuloBusca?: string;
  /**
   * Quando informado, o termo buscado fica no estado de quem chama e NUNCA vai para a URL (dado
   * pessoal não pode ir para histórico nem log); `filtros.busca` é esse estado.
   */
  aoBuscar?: (busca: string) => void;
}

/** Busca e filtros que vivem na URL (voltar/avançar e recarregar preservam o recorte), salvo `aoBuscar`. */
export function FiltrosLista({
  rotulo,
  caminho,
  filtros,
  estados,
  categorias,
  servicos,
  rotuloBusca = 'Buscar por nome',
  aoBuscar,
}: Propriedades) {
  const roteador = useRouter();
  const [valores, setValores] = useState(filtros);
  const { busca, estado, categoriaId, servicoId } = filtros;

  // A URL mudou por fora do formulário (voltar, "Limpar filtros"): os campos acompanham.
  useEffect(() => {
    setValores((atual) => ({ ...atual, busca, estado, categoriaId, servicoId }));
  }, [busca, estado, categoriaId, servicoId]);

  function filtrar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const termo = valores.busca.trim();
    aoBuscar?.(termo);
    roteador.push(urlDaLista(caminho, { ...valores, busca: aoBuscar ? '' : termo, pagina: 1 }));
  }

  function limpar() {
    aoBuscar?.('');
    setValores((atual) => ({ ...atual, busca: '' }));
  }

  return (
    <form
      // Envio antes da hidratação não pode levar o termo para a URL.
      method={aoBuscar ? 'post' : undefined}
      role="search"
      aria-label={rotulo}
      className="cartao formulario filtros"
      onSubmit={filtrar}
    >
      <div className="campo">
        <label htmlFor="filtro-busca">{rotuloBusca}</label>
        <input
          id="filtro-busca"
          name="busca"
          type="search"
          autoComplete="off"
          maxLength={120}
          value={valores.busca}
          onChange={(e) => setValores({ ...valores, busca: e.target.value })}
        />
      </div>
      {categorias && (
        <div className="campo">
          <label htmlFor="filtro-categoria">Filtrar por categoria</label>
          <select
            id="filtro-categoria"
            name="categoriaId"
            value={valores.categoriaId}
            onChange={(e) => setValores({ ...valores, categoriaId: e.target.value })}
          >
            <option value="">Todas as categorias</option>
            {categorias.map((categoria) => (
              <option key={categoria.id} value={categoria.id}>
                {categoria.nome}
              </option>
            ))}
          </select>
        </div>
      )}
      {servicos && (
        <div className="campo">
          <label htmlFor="filtro-servico">Filtrar por serviço</label>
          <select
            id="filtro-servico"
            name="servicoId"
            value={valores.servicoId}
            onChange={(e) => setValores({ ...valores, servicoId: e.target.value })}
          >
            <option value="">Todos os serviços</option>
            {servicos.map((servico) => (
              <option key={servico.id} value={servico.id}>
                {servico.nome}
              </option>
            ))}
          </select>
        </div>
      )}
      <div className="campo">
        <label htmlFor="filtro-estado">Estado</label>
        <select
          id="filtro-estado"
          name="estado"
          value={valores.estado}
          onChange={(e) => setValores({ ...valores, estado: e.target.value as EstadoFiltro })}
        >
          {(Object.keys(estados) as EstadoFiltro[]).map((opcao) => (
            <option key={opcao} value={opcao}>
              {estados[opcao]}
            </option>
          ))}
        </select>
      </div>
      <div className="acoes">
        <button type="submit" className="botao">
          Filtrar
        </button>
        <Link href={caminho} onClick={limpar}>
          Limpar filtros
        </Link>
      </div>
    </form>
  );
}
