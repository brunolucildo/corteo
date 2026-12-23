import '../global.css';
import { StatusBar } from 'expo-status-bar';
import { useState } from 'react';
import { criarClienteMobile } from '../src/api/cliente';
import { Navegacao } from '../src/navegacao';
import { ProvedorBarbearia } from '../src/sessao/provedor-barbearia';
import { ProvedorSessao } from '../src/sessao/provedor-sessao';

export default function Raiz() {
  const [cliente] = useState(criarClienteMobile);
  return (
    <ProvedorSessao cliente={cliente}>
      <StatusBar style="auto" />
      <ProvedorBarbearia>
        <Navegacao />
      </ProvedorBarbearia>
    </ProvedorSessao>
  );
}
