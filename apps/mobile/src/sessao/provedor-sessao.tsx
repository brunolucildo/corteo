import type { ClienteApi, ErroApi } from '@corteo/cliente-api';
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { preferenciaBarbearia } from '../api/cofre';

export type EstadoSessao = 'carregando' | 'indisponivel' | 'anonima' | 'autenticada';

/** Por que a pessoa voltou ao login, quando há algo a avisar. */
export type AvisoSessao =
  'expirada' | 'saida_sem_servidor' | 'saida_incompleta' | 'conta_criada' | null;

interface ContextoSessao {
  cliente: ClienteApi;
  estado: EstadoSessao;
  aviso: AvisoSessao;
  restaurar: () => Promise<void>;
  /** `null`: entrou. */
  entrar: (email: string, senha: string) => Promise<ErroApi | null>;
  sair: () => Promise<void>;
  /** A conta foi criada, mas o login automático falhou. */
  avisarContaCriada: () => void;
}

const Contexto = createContext<ContextoSessao | null>(null);

export function useSessao(): ContextoSessao {
  const contexto = useContext(Contexto);
  if (!contexto) throw new Error('useSessao fora de ProvedorSessao');
  return contexto;
}

export function ProvedorSessao({
  cliente,
  children,
}: {
  cliente: ClienteApi;
  children: ReactNode;
}) {
  const [estado, setEstado] = useState<EstadoSessao>('carregando');
  const [aviso, setAviso] = useState<AvisoSessao>(null);

  const restaurar = useCallback(async () => {
    setEstado('carregando');
    const situacao = await cliente.restaurarSessao();
    if (situacao === 'ativa') setEstado('autenticada');
    else {
      if (situacao === 'anonima') await preferenciaBarbearia.apagar();
      setEstado(situacao);
    }
  }, [cliente]);

  useEffect(() => {
    void restaurar();
  }, [restaurar]);

  useEffect(
    () =>
      cliente.aoPerderSessao(() => {
        void preferenciaBarbearia.apagar();
        setAviso('expirada');
        setEstado('anonima');
      }),
    [cliente],
  );

  const entrar = useCallback(
    async (email: string, senha: string) => {
      const resultado = await cliente.entrar(email, senha);
      if (!resultado.ok) return resultado.erro;
      setAviso(null);
      setEstado('autenticada');
      return null;
    },
    [cliente],
  );

  const sair = useCallback(async () => {
    const resultado = await cliente.sair();
    await preferenciaBarbearia.apagar();
    if (resultado.ok) setAviso(null);
    else setAviso(resultado.tokenNoAparelho ? 'saida_incompleta' : 'saida_sem_servidor');
    setEstado('anonima');
  }, [cliente]);

  const avisarContaCriada = useCallback(() => setAviso('conta_criada'), []);

  return (
    <Contexto.Provider
      value={{ cliente, estado, aviso, restaurar, entrar, sair, avisarContaCriada }}
    >
      {children}
    </Contexto.Provider>
  );
}
