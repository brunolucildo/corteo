import type { ReactNode } from 'react';
import { ProtecaoArea } from '../../sessao/provedor-sessao';

export default function LayoutArea({ children }: { children: ReactNode }) {
  return <ProtecaoArea>{children}</ProtecaoArea>;
}
