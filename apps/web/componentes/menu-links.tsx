'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useBarbearia } from '../sessao/provedor-barbearia';

export function MenuLinks() {
  const caminho = usePathname();
  const { selecionada } = useBarbearia();
  const links = [
    { href: '/area', rotulo: 'Minha conta' },
    { href: '/area/barbearias', rotulo: 'Barbearias' },
    ...(selecionada?.papel === 'administrador'
      ? [{ href: '/area/acessos', rotulo: 'Acessos' }]
      : []),
    { href: '/area/sessoes', rotulo: 'Sessões' },
  ];
  return (
    <ul>
      {links.map((link) => (
        <li key={link.href}>
          <Link href={link.href} aria-current={caminho === link.href ? 'page' : undefined}>
            {link.rotulo}
          </Link>
        </li>
      ))}
    </ul>
  );
}
