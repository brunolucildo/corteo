import type { ResultadoSaude } from '@corteo/cliente-api';
import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { useSessao } from '../sessao/provedor-sessao';
import { Botao } from './botao';
import { Alerta, Texto } from './texto';

/** Estado da API, pela função tipada `obterSaude` (mudar o contrato quebra esta tela). */
export function SaudeServidor() {
  const { cliente } = useSessao();
  const [saude, setSaude] = useState<ResultadoSaude | null>(null);

  const consultar = useCallback(async () => {
    setSaude(null);
    setSaude(await cliente.obterSaude());
  }, [cliente]);

  useEffect(() => {
    void consultar();
  }, [consultar]);

  if (saude === null) return <Texto>Verificando o servidor…</Texto>;
  if (saude.tipo === 'ok') {
    const { api, banco } = saude.dados.componentes;
    return <Texto>{`Servidor: API ${api}, banco ${banco}.`}</Texto>;
  }
  return (
    <View className="gap-2">
      <Alerta>
        {saude.tipo === 'banco_indisponivel'
          ? `Servidor com problema: banco ${saude.problema.componentes.banco}.`
          : 'Sem conexão com o servidor.'}
      </Alerta>
      <Botao rotulo="Tentar novamente" aoTocar={() => void consultar()} />
    </View>
  );
}
