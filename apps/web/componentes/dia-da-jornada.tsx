'use client';

import type { DiaDaJornada, MudancaDoDia, Resultado } from '@corteo/cliente-api';
import { useRef, useState, type FormEvent } from 'react';
import { mensagemGeral } from '../sessao/mensagens';
import { fimParaApi, fimParaCampo, NOMES_DOS_DIAS } from './horarios';
import { useAvisoDeSaida } from './usar-aviso-de-saida';

const LISTAS = ['faixas', 'intervalos'] as const;
type Lista = (typeof LISTAS)[number];

const TEXTOS: Record<
  Lista,
  { titulo: string; item: string; doItem: string; adicionar: string; vazio: string }
> = {
  faixas: {
    titulo: 'Faixas de trabalho',
    item: 'faixa',
    doItem: 'da faixa',
    adicionar: 'Adicionar faixa',
    vazio: 'Sem faixas: não trabalha neste dia.',
  },
  intervalos: {
    titulo: 'Intervalos',
    item: 'intervalo',
    doItem: 'do intervalo',
    adicionar: 'Adicionar intervalo',
    vazio: 'Sem intervalos.',
  },
};

interface Linha {
  chave: number;
  inicio: string;
  fim: string;
}

type Rascunho = Record<Lista, Linha[]>;
type Erros = Partial<Record<Lista, string>>;

/** Trechos como a API os espera. */
const paraApi = (linhas: Linha[]) =>
  linhas.map(({ inicio, fim }) => ({ inicio, fim: fimParaApi(fim) }));

const assinatura = (linhas: Linha[]) => JSON.stringify(paraApi(linhas));

interface Propriedades {
  inicial: DiaDaJornada;
  aoSalvar: (diaSemana: number, mudanca: MudancaDoDia) => Promise<Resultado<DiaDaJornada>>;
}

/** Um dia da semana, com rascunho e botão de salvar próprios. */
export function DiaDaSemana({ inicial, aoSalvar }: Propriedades) {
  const { diaSemana } = inicial;
  const nome = NOMES_DOS_DIAS[diaSemana] ?? '';
  const nomeNaFrase = nome.toLowerCase();
  const proximaChave = useRef(0);
  const formulario = useRef<HTMLFormElement>(null);

  function paraRascunho(dia: DiaDaJornada): Rascunho {
    const linhas = (trechos: DiaDaJornada['faixas']) =>
      trechos.map(({ inicio, fim }) => ({
        chave: proximaChave.current++,
        inicio,
        fim: fimParaCampo(fim),
      }));
    return { faixas: linhas(dia.faixas), intervalos: linhas(dia.intervalos) };
  }

  const [salvo, setSalvo] = useState(() => paraRascunho(inicial));
  const [rascunho, setRascunho] = useState(salvo);
  const [erros, setErros] = useState<Erros>({});
  const [erroGeral, setErroGeral] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const alteradas = LISTAS.filter(
    (lista) => assinatura(rascunho[lista]) !== assinatura(salvo[lista]),
  );
  const sujo = alteradas.length > 0;
  useAvisoDeSaida(sujo);

  function focar(seletor: string) {
    requestAnimationFrame(() => {
      formulario.current?.querySelector<HTMLElement>(seletor)?.focus();
    });
  }

  function mudar(lista: Lista, linhas: Linha[]) {
    setAviso(null);
    setRascunho((atual) => ({ ...atual, [lista]: linhas }));
  }

  function adicionar(lista: Lista) {
    const chave = proximaChave.current++;
    mudar(lista, [...rascunho[lista], { chave, inicio: '', fim: '' }]);
    focar(`[name="${lista}-inicio-${chave}"]`);
  }

  function remover(lista: Lista, chave: number) {
    mudar(
      lista,
      rascunho[lista].filter((linha) => linha.chave !== chave),
    );
    focar(`[data-adicionar="${lista}"]`);
  }

  function descartar() {
    setRascunho(salvo);
    setErros({});
    setErroGeral(null);
    setAviso('Alterações descartadas.');
    focar('[type="submit"]');
  }

  function mostrarErros(novos: Erros) {
    setErros(novos);
    const primeira = LISTAS.find((lista) => novos[lista]);
    if (primeira) focar(`[data-lista="${primeira}"] input, [data-adicionar="${primeira}"]`);
  }

  async function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (enviando) return;
    setErroGeral(null);
    setAviso(null);
    if (!sujo) {
      setAviso('Nenhuma alteração para salvar.');
      return;
    }
    const novos: Erros = {};
    for (const lista of LISTAS) {
      if (rascunho[lista].some((linha) => linha.inicio === '' || linha.fim === '')) {
        novos[lista] = 'Preencha o início e o fim de cada horário.';
      }
    }
    if (Object.keys(novos).length > 0) {
      mostrarErros(novos);
      return;
    }
    setErros({});
    const mudanca: MudancaDoDia = {};
    for (const lista of alteradas) mudanca[lista] = paraApi(rascunho[lista]);
    setEnviando(true);
    const resultado = await aoSalvar(diaSemana, mudanca);
    setEnviando(false);
    if (resultado.ok) {
      const novo = paraRascunho(resultado.dados);
      setSalvo(novo);
      setRascunho(novo);
      setAviso(`Horários de ${nomeNaFrase} salvos.`);
      return;
    }
    const { erro } = resultado;
    if (erro.tipo === 'nao_autenticado') return;
    const doServidor: Erros = {};
    if (erro.tipo === 'validacao') {
      for (const { campo, mensagem } of erro.erros) {
        const lista = LISTAS.find((l) => l === campo);
        if (lista && !doServidor[lista]) doServidor[lista] = mensagem;
      }
    }
    if (Object.keys(doServidor).length === 0) setErroGeral(mensagemGeral(erro));
    mostrarErros(doServidor);
  }

  return (
    <form
      ref={formulario}
      method="post"
      className="cartao formulario"
      aria-labelledby={`dia-${diaSemana}`}
      onSubmit={(e) => void enviar(e)}
      noValidate
    >
      <h3 id={`dia-${diaSemana}`}>{nome}</h3>
      <p id={`dia-${diaSemana}-ajuda`}>No fim, 00:00 significa meia-noite, no fim do dia.</p>
      <div role="alert" className="alerta-erro" hidden={erroGeral === null}>
        {erroGeral}
      </div>
      {LISTAS.map((lista) => {
        const textos = TEXTOS[lista];
        const idErro = `dia-${diaSemana}-${lista}-erro`;
        return (
          <fieldset
            key={lista}
            data-lista={lista}
            className="aceites"
            aria-describedby={erros[lista] ? idErro : undefined}
          >
            <legend>{textos.titulo}</legend>
            {rascunho[lista].length === 0 && <p>{textos.vazio}</p>}
            {rascunho[lista].map((linha, indice) => (
              <div key={linha.chave} className="acoes">
                {(['inicio', 'fim'] as const).map((ponta) => {
                  const id = `dia-${diaSemana}-${lista}-${ponta}-${linha.chave}`;
                  return (
                    <div key={ponta} className="campo">
                      <label htmlFor={id}>
                        {ponta === 'inicio' ? 'Início' : 'Fim'} {textos.doItem} {indice + 1}
                      </label>
                      <input
                        id={id}
                        name={`${lista}-${ponta}-${linha.chave}`}
                        type="time"
                        autoComplete="off"
                        required
                        value={linha[ponta]}
                        aria-invalid={erros[lista] ? true : undefined}
                        aria-describedby={
                          [ponta === 'fim' && `dia-${diaSemana}-ajuda`, erros[lista] && idErro]
                            .filter(Boolean)
                            .join(' ') || undefined
                        }
                        onChange={(e) =>
                          mudar(
                            lista,
                            rascunho[lista].map((outra) =>
                              outra.chave === linha.chave
                                ? { ...outra, [ponta]: e.target.value }
                                : outra,
                            ),
                          )
                        }
                      />
                    </div>
                  );
                })}
                <button
                  type="button"
                  className="botao botao-secundario"
                  aria-label={`Remover ${textos.item} ${indice + 1} de ${nomeNaFrase}`}
                  onClick={() => remover(lista, linha.chave)}
                >
                  Remover
                </button>
              </div>
            ))}
            {erros[lista] && (
              <p id={idErro} role="alert" className="erro-campo">
                {erros[lista]}
              </p>
            )}
            <button
              type="button"
              data-adicionar={lista}
              className="botao botao-secundario"
              aria-label={`${textos.adicionar} em ${nomeNaFrase}`}
              onClick={() => adicionar(lista)}
            >
              {textos.adicionar}
            </button>
          </fieldset>
        );
      })}
      <div role="status" aria-live="polite" className={aviso ? 'aviso' : 'aviso-vazio'}>
        {aviso}
      </div>
      <div className="acoes">
        <button
          type="submit"
          className="botao"
          aria-disabled={enviando}
          aria-label={enviando ? undefined : `Salvar ${nomeNaFrase}`}
        >
          {enviando ? 'Salvando…' : 'Salvar'}
        </button>
        {sujo && (
          <button
            type="button"
            className="botao botao-secundario"
            aria-label={`Descartar alterações de ${nomeNaFrase}`}
            onClick={descartar}
          >
            Descartar alterações
          </button>
        )}
      </div>
    </form>
  );
}
