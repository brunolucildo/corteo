import type { NextConfig } from 'next';

const config: NextConfig = {
  // O cliente da API é TypeScript gerado no workspace e consumido pelo código-fonte.
  transpilePackages: ['@corteo/cliente-api'],
  reactStrictMode: true,
  poweredByHeader: false,
};

export default config;
