'use client';

import type { Vinculo } from '@corteo/cliente-api';
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { cliente } from './cliente';

/** Só o id da barbearia escolhida é guardado; nome e papel vêm sempre de `GET /v1/vinculos`. */
const CHAVE = 'corteo.barbearia';

function lerGuardada(): string | null {
  try {
    return window.localStorage.getItem(CHAVE);
  } catch {
    return null; // Armazenamento bloqueado: a escolha vale só enquanto a página está aberta.
  }
}

function guardar(id: string | null): void {
  try {
    if (id === null) window.localStorage.removeItem(CHAVE);
    else window.localStorage.setItem(CHAVE, id);
  } catch {
    // Idem.
  }
}

export const esquecerBarbearia = (): void => guardar(null);

/** A preferida, se a conta ainda tem vínculo ativo nela; com um só vínculo, ele. */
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
  escolher: (barbeariaId: string) => void;
  /** Acrescenta o vínculo recém-criado e o seleciona. */
  incluir: (vinculo: Vinculo) => void;
  /** Revalida os vínculos; `null` se não foi possível (mantém o que já havia). */
  recarregar: () => Promise<Vinculo[] | null>;
}

const Contexto = createContext<ContextoBarbearia | null>(null);

export function useBarbearia(): ContextoBarbearia {
  const contexto = useContext(Contexto);
  if (!contexto) throw new Error('useBarbearia fora de ProvedorBarbearia');
  return contexto;
}

export function ProvedorBarbearia({ children }: { children: ReactNode }) {
  const [estado, setEstado] = useState<EstadoBarbearia>({ tipo: 'carregando' });

  const recarregar = useCallback(async () => {
    setEstado((atual) => (atual.tipo === 'erro' ? { tipo: 'carregando' } : atual));
    const resultado = await cliente.listarVinculos();
    if (!resultado.ok) {
      if (resultado.erro.tipo !== 'nao_autenticado') {
        setEstado((atual) => (atual.tipo === 'pronto' ? atual : { tipo: 'erro' }));
      }
      return null;
    }
    const vinculos = resultado.dados;
    setEstado((atual) => {
      const preferida = atual.tipo === 'pronto' ? atual.escolhidaId : lerGuardada();
      return { tipo: 'pronto', vinculos, escolhidaId: escolhaValida(vinculos, preferida) };
    });
    return vinculos;
  }, []);

  useEffect(() => {
    void recarregar();
  }, [recarregar]);

  const escolhidaId = estado.tipo === 'pronto' ? estado.escolhidaId : undefined;
  useEffect(() => {
    if (escolhidaId !== undefined) guardar(escolhidaId);
  }, [escolhidaId]);

  const escolher = useCallback((barbeariaId: string) => {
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
    <Contexto.Provider value={{ estado, selecionada, escolher, incluir, recarregar }}>
      {children}
    </Contexto.Provider>
  );
}
