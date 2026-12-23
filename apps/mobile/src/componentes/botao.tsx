import { ActivityIndicator, Pressable, Text } from 'react-native';
import { ALVO_MINIMO } from '../tema/tokens';

const CAIXA = {
  principal: 'bg-acento dark:bg-escuro-acento',
  secundario:
    'border border-borda bg-superficie dark:border-escuro-borda dark:bg-escuro-superficie',
};

const ROTULO = {
  principal: 'text-acento-texto dark:text-escuro-acento-texto',
  secundario: 'text-texto dark:text-escuro-texto',
};

export function Botao({
  rotulo,
  aoTocar,
  ocupado = false,
  variante = 'principal',
}: {
  rotulo: string;
  aoTocar: () => void;
  ocupado?: boolean;
  variante?: keyof typeof CAIXA;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={rotulo}
      accessibilityState={{ disabled: ocupado, busy: ocupado }}
      disabled={ocupado}
      onPress={aoTocar}
      style={{ minHeight: ALVO_MINIMO, minWidth: ALVO_MINIMO }}
      className={`flex-row items-center justify-center gap-2 rounded-lg px-4 ${CAIXA[variante]}`}
    >
      {ocupado ? <ActivityIndicator /> : null}
      <Text className={`text-base font-semibold ${ROTULO[variante]}`}>{rotulo}</Text>
    </Pressable>
  );
}
