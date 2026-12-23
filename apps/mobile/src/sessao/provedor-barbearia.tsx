import type { Vinculo } from '@corteo/cliente-api';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { preferenciaBarbearia } from '../api/cofre';
import { useSessao } from './provedor-sessao';

/** A preferida, se a conta ainda tem vínculo nela; com um só vínculo, ele. */
function escolhaValida(vinculos: Vinculo[], preferida: string | null): string | null {
  if (vinculos.some((v) => v.barbeariaId === preferida)) return preferida;
  return vinculos.length === 1 ? (vinculos[0]?.barbeariaId ?? null) : null;
}

export type EstadoBarbearia =
  | { tipo: 'carregando' }
  | { tipo: 'erro' }
  | { tipo: 'pronto'; vinculos: Vinculo[]; escolhidaId: string | null };

interface ContextoBarbearia {
  estado: EstadoBarbearia;
  selecionada: Vinculo | null;
  /** Recado sobre os vínculos (entrada concluída, acesso que mudou). */
  aviso: string | null;
  avisar: (aviso: string | null) => void;
  escolher: (barbeariaId: string) => void;
  /** Acrescenta o vínculo recém-criado e o seleciona. */
  incluir: (vinculo: Vinculo) => void;
  recarregar: () => Promise<void>;
}

const Contexto = createContext<ContextoBarbearia | null>(null);

export function useBarbearia(): ContextoBarbearia {
  const contexto = useContext(Contexto);
  if (!contexto) throw new Error('useBarbearia fora de ProvedorBarbearia');
  return contexto;
}

export function ProvedorBarbearia({ children }: { children: ReactNode }) {
  const { cliente, estado: sessao } = useSessao();
  const [estado, setEstado] = useState<EstadoBarbearia>({ tipo: 'carregando' });
  const [aviso, avisar] = useState<string | null>(null);
  // Muda a cada entrada ou saída: uma resposta que chega depois é descartada.
  const geracao = useRef(0);

  const recarregar = useCallback(async () => {
    const minha = geracao.current;
    setEstado((atual) => (atual.tipo === 'erro' ? { tipo: 'carregando' } : atual));
    const [resultado, guardada] = await Promise.all([
      cliente.listarVinculos(),
      preferenciaBarbearia.ler(),
    ]);
    if (minha !== geracao.current) return;
    if (!resultado.ok) {
      if (resultado.erro.tipo !== 'nao_autenticado') {
        setEstado((atual) => (atual.tipo === 'pronto' ? atual : { tipo: 'erro' }));
      }
      return;
    }
    const vinculos = resultado.dados;
    setEstado((atual) => {
      const preferida = atual.tipo === 'pronto' ? atual.escolhidaId : guardada;
      return { tipo: 'pronto', vinculos, escolhidaId: escolhaValida(vinculos, preferida) };
    });
  }, [cliente]);

  useEffect(() => {
    geracao.current += 1;
    setEstado({ tipo: 'carregando' });
    avisar(null);
    if (sessao === 'autenticada') void recarregar();
  }, [sessao, recarregar]);

  const escolhidaId = estado.tipo === 'pronto' ? estado.escolhidaId : undefined;
  useEffect(() => {
    if (escolhidaId === undefined) return;
    void (escolhidaId === null
      ? preferenciaBarbearia.apagar()
      : preferenciaBarbearia.gravar(escolhidaId));
  }, [escolhidaId]);

  const escolher = useCallback((barbeariaId: string) => {
    avisar(null);
    setEstado((atual) =>
      atual.tipo === 'pronto' ? { ...atual, escolhidaId: barbeariaId } : atual,
    );
  }, []);

  const incluir = useCallback((vinculo: Vinculo) => {
    setEstado((atual) => {
      const anteriores = atual.tipo === 'pronto' ? atual.vinculos : [];
      const outros = anteriores.filter((v) => v.barbeariaId !== vinculo.barbeariaId);
      return { tipo: 'pronto', vinculos: [...outros, vinculo], escolhidaId: vinculo.barbeariaId };
    });
  }, []);

  const selecionada =
    estado.tipo === 'pronto'
      ? (estado.vinculos.find((v) => v.barbeariaId === estado.escolhidaId) ?? null)
      : null;

  return (
    <Contexto.Provider
      value={{ estado, selecionada, aviso, avisar, escolher, incluir, recarregar }}
    >
      {children}
    </Contexto.Provider>
  );
}
