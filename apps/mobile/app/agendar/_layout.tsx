import { Redirect, Stack } from 'expo-router';
import { ProvedorAgendamento, useAgendamento } from '../../src/agendamento/provedor-agendamento';
import { useBarbearia } from '../../src/sessao/provedor-barbearia';

function Passos() {
  const { escolhas } = useAgendamento();
  const feito = escolhas.confirmado !== null;
  // Criado o agendamento, os passos deixam de existir: o voltar não retorna ao resumo.
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Protected guard={!feito}>
        <Stack.Screen name="index" />
        <Stack.Screen name="profissional" />
        <Stack.Screen name="horario" />
        <Stack.Screen name="resumo" />
      </Stack.Protected>
      <Stack.Protected guard={feito}>
        <Stack.Screen name="confirmado" />
      </Stack.Protected>
    </Stack>
  );
}

export default function Agendar() {
  const { selecionada } = useBarbearia();
  if (selecionada?.papel !== 'cliente') return <Redirect href="/" />;
  // `key`: trocar de barbearia recomeça o fluxo.
  return (
    <ProvedorAgendamento key={selecionada.barbeariaId} barbeariaId={selecionada.barbeariaId}>
      <Passos />
    </ProvedorAgendamento>
  );
}
