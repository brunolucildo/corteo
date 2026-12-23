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
      ? [
          { href: '/area/agenda', rotulo: 'Agenda' },
          { href: '/area/clientes', rotulo: 'Clientes' },
          { href: '/area/profissionais', rotulo: 'Profissionais' },
          { href: '/area/servicos', rotulo: 'Serviços' },
          { href: '/area/categorias', rotulo: 'Categorias' },
          { href: '/area/acessos', rotulo: 'Acessos' },
        ]
      : []),
    { href: '/area/sessoes', rotulo: 'Sessões' },
  ];
  /** `page` na própria página; `true` numa página dentro da seção (ex.: edição). */
  function situacao(href: string) {
    if (caminho === href) return 'page';
    return href !== '/area' && caminho.startsWith(`${href}/`) ? 'true' : undefined;
  }
  return (
    <ul>
      {links.map((link) => (
        <li key={link.href}>
          <Link href={link.href} aria-current={situacao(link.href)}>
            {link.rotulo}
          </Link>
        </li>
      ))}
    </ul>
  );
}
