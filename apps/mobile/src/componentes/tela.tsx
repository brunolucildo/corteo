import type { ReactNode } from 'react';
import { KeyboardAvoidingView, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

export function Tela({
  titulo,
  alinhamento = 'centro',
  children,
}: {
  titulo: string;
  /** Telas com listas começam no topo. */
  alinhamento?: 'centro' | 'topo';
  children: ReactNode;
}) {
  return (
    <View className="flex-1 bg-fundo dark:bg-escuro-fundo">
      <SafeAreaView style={{ flex: 1 }}>
        {/* `padding` nas duas plataformas: com edge-to-edge o Android não redimensiona a janela. */}
        <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
          <ScrollView
            contentContainerStyle={{
              flexGrow: 1,
              justifyContent: alinhamento === 'topo' ? 'flex-start' : 'center',
            }}
            keyboardShouldPersistTaps="handled"
          >
            <View className="gap-4 p-6">
              <Text
                accessibilityRole="header"
                className="text-2xl font-bold text-texto dark:text-escuro-texto"
              >
                {titulo}
              </Text>
              {children}
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </View>
  );
}
