import { VERSAO_TERMOS } from '@corteo/cliente-api';
import { TelaDocumento } from '../src/telas/documento';

export default function Termos() {
  return <TelaDocumento titulo="Termos de uso" versao={VERSAO_TERMOS} />;
}
