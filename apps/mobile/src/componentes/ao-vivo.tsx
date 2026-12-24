import type { EstadoAoVivo } from '@corteo/cliente-api';
import { useIsFocused } from 'expo-router';
import { Text, View } from 'react-native';
import { useAoVivo } from '../tempo-real/usar-ao-vivo';

const TEXTO: Record<EstadoAoVivo, string | null> = {
  conectando: 'Conectando…',
  ao_vivo: null,
  indisponivel: 'Atualização ao vivo indisponível',
};

/** Indicador discreto; a mudança é anunciada pelo leitor de tela sem mover o foco. */
export function IndicadorAoVivo({ estado }: { estado: EstadoAoVivo }) {
  const texto = TEXTO[estado];
  return (
    <View accessibilityLiveRegion="polite">
      {texto ? <Text className="text-sm text-suave dark:text-escuro-suave">{texto}</Text> : null}
    </View>
  );
}

/** A conexão do início: fecha quando outra tela está por cima. */
export function AoVivo({ barbeariaId }: { barbeariaId: string }) {
  const ativo = useIsFocused();
  return <IndicadorAoVivo estado={useAoVivo(barbeariaId, { ativo })} />;
}
