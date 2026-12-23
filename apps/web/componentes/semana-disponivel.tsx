'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useRef } from 'react';
import { cliente } from '../sessao/cliente';
import { Carregando, ErroDeCarga } from './estados-carga';
import { formatarDataComDia, somarDias } from './horarios';
import { useCarga } from './usar-carga';

const DIAS = 7;

interface Propriedades {
  barbeariaId: string;
  profissionalId: string;
  versao: number;
  aoProibir: () => Promise<void>;
}

/** Janelas livres de 7 dias, no fuso da barbearia; sem data, a API começa em "hoje". */
export function SemanaDisponivel({ barbeariaId, profissionalId, versao, aoProibir }: Propriedades) {
  const roteador = useRouter();
  const caminho = usePathname();
  const parametros = useSearchParams();
  const pedida = parametros.get('semana') ?? '';
  const data = /^20\d\d-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(pedida) ? pedida : null;

  /** A semana vive na URL; `null` volta a "hoje". */
  function irPara(semana: string | null) {
    const novos = new URLSearchParams(parametros);
    if (semana === null) novos.delete('semana');
    else novos.set('semana', semana);
    const consulta = novos.toString();
    roteador.replace(consulta === '' ? caminho : `${caminho}?${consulta}`, { scroll: false });
  }
  const buscar = useCallback(
    () =>
      cliente.consultarDisponibilidade(barbeariaId, profissionalId, {
        dias: DIAS,
        ...(data === null ? {} : { data }),
      }),
    [barbeariaId, profissionalId, data],
  );
  const { carga, carregar } = useCarga(buscar, aoProibir);

  // Só a gravação dispara a recarga: a troca de semana já recarrega por `useCarga`.
  const versaoCarregada = useRef(versao);
  useEffect(() => {
    if (versaoCarregada.current === versao) return;
    versaoCarregada.current = versao;
    void carregar(true);
  }, [versao, carregar]);

  const inicio = data ?? (carga.tipo === 'pronto' ? (carga.dados.dias[0]?.data ?? null) : null);

  return (
    <section className="secao-horarios" aria-labelledby="titulo-semana">
      <h2 id="titulo-semana" className="titulo-secundario">
        Disponibilidade da semana
      </h2>
      <div className="acoes">
        <button
          type="button"
          className="botao botao-secundario"
          aria-disabled={inicio === null}
          onClick={() => inicio !== null && irPara(somarDias(inicio, -DIAS))}
        >
          Semana anterior
        </button>
        <button
          type="button"
          className="botao botao-secundario"
          aria-disabled={inicio === null}
          onClick={() => inicio !== null && irPara(somarDias(inicio, DIAS))}
        >
          Próxima semana
        </button>
        {data !== null && (
          <button type="button" className="botao botao-secundario" onClick={() => irPara(null)}>
            Voltar para hoje
          </button>
        )}
      </div>
      <div aria-live="polite">
        {carga.tipo === 'carregando' && <Carregando texto="Carregando a semana…" />}
        {carga.tipo === 'erro' && (
          <ErroDeCarga
            titulo="Não foi possível carregar a disponibilidade"
            aoRepetir={() => void carregar()}
          />
        )}
        {carga.tipo === 'pronto' && (
          <div className="cartao">
            <p>
              Horários no fuso da barbearia: <span translate="no">{carga.dados.fuso}</span>
            </p>
            <ul className="semana" aria-label="Disponibilidade por dia">
              {carga.dados.dias.map((dia) => (
                <li key={dia.data}>
                  <strong>{formatarDataComDia(dia.data)}</strong>
                  <span>
                    {dia.janelas.length === 0
                      ? 'Sem horários livres'
                      : dia.janelas.map((janela) => `${janela.inicio} às ${janela.fim}`).join(', ')}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </section>
  );
}
