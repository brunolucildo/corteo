import type { Metadata } from 'next';
import { PainelConta } from '../../../componentes/painel-conta';

export const metadata: Metadata = { title: 'Minha conta · Corteo' };

export default function PaginaArea() {
  return <PainelConta />;
}
