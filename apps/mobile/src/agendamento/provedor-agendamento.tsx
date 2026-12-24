import type { ErroApi } from '@corteo/cliente-api';
import { useRouter } from 'expo-router';
import {
  createContext,
  useCallback,
  useContext,
  useReducer,
  useRef,
  useState,
  type Dispatch,
  type ReactNode,
} from 'react';
import { useEnvioUnico } from '../componentes/envio-unico';
import { useBarbearia } from '../sessao/provedor-barbearia';
import { gerarChave } from './chave';
import { ESCOLHAS_INICIAIS, reduzir, type Acao, type Escolhas } from './escolhas';
import { ACESSO_MUDOU } from './mensagens';

interface ContextoAgendamento {
  barbeariaId: string;
  escolhas: Escolhas;
  despachar: Dispatch<Acao>;
  /** A mesma chave para o mesmo conteúdo, mesmo depois de outros envios. */
  chaveDe: (conteudo: string) => string;
  /** Há um envio no ar, ainda que a tela que o fez já tenha sido fechada. */
  enviando: boolean;
  /** Executa o envio; enquanto ele não termina, outro é ignorado. */
  enviarUmaVez: (trabalho: () => Promise<void>) => Promise<void>;
  /** `true`: era perda de acesso e o app já está voltando ao início. */
  tratarProibido: (erro: ErroApi) => boolean;
}

const Contexto = createContext<ContextoAgendamento | null>(null);

export function useAgendamento(): ContextoAgendamento {
  const contexto = useContext(Contexto);
  if (!contexto) throw new Error('useAgendamento fora de ProvedorAgendamento');
  return contexto;
}

/** Estado do fluxo, só em memória: sair do fluxo ou trocar de barbearia o descarta. */
export function ProvedorAgendamento({
  barbeariaId,
  children,
}: {
  barbeariaId: string;
  children: ReactNode;
}) {
  const roteador = useRouter();
  const { avisar, recarregar } = useBarbearia();
  const [escolhas, despachar] = useReducer(reduzir, ESCOLHAS_INICIAIS);
  const chaves = useRef(new Map<string, string>());
  const [enviando, setEnviando] = useState(false);
  const umaVez = useEnvioUnico();

  const chaveDe = useCallback((conteudo: string) => {
    const chave = chaves.current.get(conteudo) ?? gerarChave();
    chaves.current.set(conteudo, chave);
    return chave;
  }, []);

  const enviarUmaVez = useCallback(
    (trabalho: () => Promise<void>) =>
      umaVez(async () => {
        setEnviando(true);
        try {
          await trabalho();
        } finally {
          setEnviando(false);
        }
      }),
    [umaVez],
  );

  const tratarProibido = useCallback(
    (erro: ErroApi) => {
      if (erro.tipo !== 'proibido') return false;
      avisar(ACESSO_MUDOU);
      roteador.dismissTo('/');
      void recarregar();
      return true;
    },
    [avisar, recarregar, roteador],
  );

  return (
    <Contexto.Provider
      value={{
        barbeariaId,
        escolhas,
        despachar,
        chaveDe,
        enviando,
        enviarUmaVez,
        tratarProibido,
      }}
    >
      {children}
    </Contexto.Provider>
  );
}
