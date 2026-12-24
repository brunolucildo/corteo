import { Stack } from 'expo-router';
import { useSessao } from './sessao/provedor-sessao';
import { TelaAbertura } from './telas/abertura';

/** As rotas disponíveis seguem o estado da sessão; nada de dado pessoal em parâmetro de rota. */
export function Navegacao() {
  const { estado } = useSessao();
  if (estado === 'carregando' || estado === 'indisponivel') return <TelaAbertura />;
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Protected guard={estado === 'autenticada'}>
        <Stack.Screen name="index" />
        <Stack.Screen name="barbearias" />
        <Stack.Screen name="codigo" />
        <Stack.Screen name="agendar" />
      </Stack.Protected>
      <Stack.Protected guard={estado === 'anonima'}>
        <Stack.Screen name="entrar" />
        <Stack.Screen name="cadastro" />
        <Stack.Screen name="termos" />
        <Stack.Screen name="privacidade" />
      </Stack.Protected>
    </Stack>
  );
}
