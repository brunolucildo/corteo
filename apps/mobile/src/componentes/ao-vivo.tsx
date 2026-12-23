import type { EstadoAoVivo } from '@corteo/cliente-api';
import { useEffect, useState } from 'react';
import { AppState, Text, View } from 'react-native';
import { useSessao } from '../sessao/provedor-sessao';

const TEXTO: Record<EstadoAoVivo, string | null> = {
  conectando: 'Conectando…',
  ao_vivo: null,
  indisponivel: 'Atualização ao vivo indisponível',
};

/** Acompanha os eventos da barbearia com o app em primeiro plano; em segundo plano, fecha. */
function useAoVivo(barbeariaId: string): EstadoAoVivo {
  const { cliente } = useSessao();
  const [estado, setEstado] = useState<EstadoAoVivo>('conectando');

  useEffect(() => {
    let fechar: (() => void) | null = null;
    const ajustar = (situacao: string): void => {
      // `inactive` (iOS) é passageiro: só o segundo plano fecha.
      if (situacao === 'background') {
        fechar?.();
        fechar = null;
      } else if (situacao === 'active' && !fechar) {
        setEstado('conectando');
        fechar = cliente.acompanharEventos(barbeariaId, { aoEstado: setEstado });
      }
    };
    ajustar(AppState.currentState === 'background' ? 'background' : 'active');
    const assinatura = AppState.addEventListener('change', ajustar);
    return () => {
      assinatura.remove();
      fechar?.();
    };
  }, [barbeariaId, cliente]);

  return estado;
}

/** Indicador discreto; a mudança é anunciada pelo leitor de tela sem mover o foco. */
export function AoVivo({ barbeariaId }: { barbeariaId: string }) {
  const texto = TEXTO[useAoVivo(barbeariaId)];
  return (
    <View accessibilityLiveRegion="polite">
      {texto ? <Text className="text-sm text-suave dark:text-escuro-suave">{texto}</Text> : null}
    </View>
  );
}
