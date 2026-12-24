import { Pressable, Text, View } from 'react-native';
import { ALVO_MINIMO } from '../tema/tokens';

/**
 * Opção de escolha múltipla (`checkbox`) ou única (`radio`). A seleção é mostrada por marca, não só
 * por cor; o contorno usa a cor do texto, que tem contraste.
 */
export function Opcao({
  tipo,
  rotulo,
  detalhe,
  rotuloAcessivel,
  marcado,
  aoTocar,
}: {
  tipo: 'checkbox' | 'radio';
  rotulo: string;
  detalhe?: string;
  rotuloAcessivel?: string;
  marcado: boolean;
  aoTocar: () => void;
}) {
  return (
    <Pressable
      accessibilityRole={tipo}
      accessibilityLabel={rotuloAcessivel ?? (detalhe ? `${rotulo}, ${detalhe}` : rotulo)}
      accessibilityState={{ checked: marcado }}
      onPress={aoTocar}
      style={{ minHeight: ALVO_MINIMO, minWidth: ALVO_MINIMO }}
      className={`flex-row items-center gap-3 rounded-lg border bg-superficie px-3 py-2 dark:bg-escuro-superficie ${
        marcado ? 'border-texto dark:border-escuro-texto' : 'border-borda dark:border-escuro-borda'
      }`}
    >
      <View
        className={`h-6 w-6 items-center justify-center border border-texto dark:border-escuro-texto ${
          tipo === 'radio' ? 'rounded-full' : 'rounded'
        }`}
      >
        {/* A caixa tem tamanho fixo: a marca não pode crescer com a fonte, ou seria cortada. */}
        {marcado && tipo === 'radio' ? (
          <View className="h-3 w-3 rounded-full bg-texto dark:bg-escuro-texto" />
        ) : null}
        {marcado && tipo === 'checkbox' ? (
          <Text allowFontScaling={false} className="text-base text-texto dark:text-escuro-texto">
            ✓
          </Text>
        ) : null}
      </View>
      {/* `shrink`: nome longo ou fonte grande quebra linha em vez de sair da tela. */}
      <View className="shrink">
        <Text className="text-base text-texto dark:text-escuro-texto">{rotulo}</Text>
        {detalhe ? (
          <Text className="text-sm text-suave dark:text-escuro-suave">{detalhe}</Text>
        ) : null}
      </View>
    </Pressable>
  );
}
