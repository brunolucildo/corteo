import { useState } from 'react';
import { useSessao } from '../sessao/provedor-sessao';
import { Botao } from './botao';
import { useEnvioUnico } from './envio-unico';

export function BotaoSair() {
  const { sair } = useSessao();
  const [saindo, setSaindo] = useState(false);
  const umaVez = useEnvioUnico();
  return (
    <Botao
      rotulo="Sair"
      variante="secundario"
      ocupado={saindo}
      aoTocar={() => {
        setSaindo(true);
        void umaVez(sair);
      }}
    />
  );
}
