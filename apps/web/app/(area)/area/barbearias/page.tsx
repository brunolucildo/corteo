import type { Metadata } from 'next';
import { EscolhaBarbearia } from '../../../../componentes/escolha-barbearia';

export const metadata: Metadata = { title: 'Barbearias · Corteo' };

export default function PaginaBarbearias() {
  return <EscolhaBarbearia />;
}
