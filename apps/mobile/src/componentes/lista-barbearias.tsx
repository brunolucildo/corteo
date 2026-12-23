import type { Papel, Vinculo } from '@corteo/cliente-api';
import { View } from 'react-native';
import { Botao } from './botao';
import { Texto } from './texto';

export const ROTULO_PAPEL: Record<Papel, string> = {
  cliente: 'Cliente',
  barbeiro: 'Barbeiro',
  administrador: 'Administrador',
};

export function ListaBarbearias({
  vinculos,
  selecionadaId,
  aoEscolher,
}: {
  vinculos: Vinculo[];
  selecionadaId: string | null;
  aoEscolher: (barbeariaId: string) => void;
}) {
  return (
    <>
      <Texto>Escolha a barbearia que você quer usar.</Texto>
      {vinculos.map((v) => (
        <View key={v.barbeariaId} className="gap-1">
          <Texto>
            {`${ROTULO_PAPEL[v.papel]}${v.barbeariaId === selecionadaId ? ' (selecionada)' : ''}`}
          </Texto>
          <Botao
            rotulo={`Escolher ${v.barbeariaNome}`}
            variante="secundario"
            aoTocar={() => aoEscolher(v.barbeariaId)}
          />
        </View>
      ))}
    </>
  );
}
