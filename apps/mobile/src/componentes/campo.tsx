import { Text, TextInput, View, type TextInputProps } from 'react-native';
import { ALVO_MINIMO } from '../tema/tokens';
import { Alerta } from './texto';

export function Campo({
  rotulo,
  erro,
  ...entrada
}: TextInputProps & { rotulo: string; erro?: string | undefined }) {
  return (
    <View className="gap-1">
      <Text className="text-base text-texto dark:text-escuro-texto">{rotulo}</Text>
      <TextInput
        accessibilityLabel={rotulo}
        autoCapitalize="none"
        autoCorrect={false}
        style={{ minHeight: ALVO_MINIMO }}
        className="rounded-lg border border-borda bg-superficie px-3 text-base text-texto dark:border-escuro-borda dark:bg-escuro-superficie dark:text-escuro-texto"
        {...entrada}
      />
      {erro ? <Alerta>{erro}</Alerta> : null}
    </View>
  );
}
