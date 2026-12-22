import type { Metadata } from 'next';
import { ListaSessoes } from '../../../../componentes/lista-sessoes';

export const metadata: Metadata = { title: 'Sessões · Corteo' };

export default function PaginaSessoes() {
  return <ListaSessoes />;
}
