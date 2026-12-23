import { VERSAO_PRIVACIDADE } from '@corteo/cliente-api';
import { TelaDocumento } from '../src/telas/documento';

export default function Privacidade() {
  return <TelaDocumento titulo="Política de privacidade" versao={VERSAO_PRIVACIDADE} />;
}
