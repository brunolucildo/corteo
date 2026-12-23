import { Pressable, Text, View } from 'react-native';
import { ALVO_MINIMO } from '../tema/tokens';
import { Alerta } from './texto';

/** Caixa de aceite de um documento. Começa sempre desmarcada. */
export function Aceite({
  rotulo,
  marcado,
  aoAlternar,
  erro,
}: {
  rotulo: string;
  marcado: boolean;
  aoAlternar: () => void;
  erro?: string | undefined;
}) {
  return (
    <View className="gap-1">
      <Pressable
        accessibilityRole="checkbox"
        accessibilityLabel={rotulo}
        accessibilityState={{ checked: marcado }}
        onPress={aoAlternar}
        style={{ minHeight: ALVO_MINIMO, minWidth: ALVO_MINIMO }}
        className="flex-row items-center gap-3"
      >
        <View className="h-6 w-6 items-center justify-center rounded border border-texto dark:border-escuro-texto">
          <Text className="text-base text-texto dark:text-escuro-texto">{marcado ? '✓' : ''}</Text>
        </View>
        <Text className="flex-1 text-base text-texto dark:text-escuro-texto">{rotulo}</Text>
      </Pressable>
      {erro ? <Alerta>{erro}</Alerta> : null}
    </View>
  );
}
