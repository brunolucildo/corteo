import type { NextConfig } from 'next';

const config: NextConfig = {
  // O cliente da API é TypeScript gerado no workspace e consumido pelo código-fonte.
  transpilePackages: ['@corteo/cliente-api'],
  reactStrictMode: true,
  poweredByHeader: false,
  async headers() {
    return [
      {
        // O link de redefinição leva o token no fragmento; sem referrer, nada vaza a outros sites.
        source: '/redefinir-senha',
        headers: [{ key: 'Referrer-Policy', value: 'no-referrer' }],
      },
    ];
  },
};

export default config;
