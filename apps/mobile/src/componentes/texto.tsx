import type { ReactNode } from 'react';
import { Text } from 'react-native';

export function Texto({ children }: { children: ReactNode }) {
  return <Text className="text-base text-suave dark:text-escuro-suave">{children}</Text>;
}

/** Mensagem de erro, anunciada pelo leitor de tela. */
export function Alerta({ children }: { children: ReactNode }) {
  return (
    <Text
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      className="text-base text-erro dark:text-escuro-erro"
    >
      {children}
    </Text>
  );
}
