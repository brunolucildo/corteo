import { Text, View } from 'react-native';

/** Rótulo e valor de um resumo, lidos juntos pelo leitor de tela. */
export function Linha({ rotulo, valor }: { rotulo: string; valor: string }) {
  return (
    <View accessible>
      <Text className="text-sm text-suave dark:text-escuro-suave">{rotulo}</Text>
      <Text className="text-base text-texto dark:text-escuro-texto">{valor}</Text>
    </View>
  );
}
