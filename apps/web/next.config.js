/** @type {import('next').NextConfig} */
const nextConfig = {
  transpilePackages: ['@jobos/ui', '@jobos/shared', '@jobos/types', '@jobos/utils'],
  async rewrites() {
    const target = process.env.API_PROXY_TARGET?.replace(/\/$/, '');
    if (!target) {
      return [];
    }
    return [
      {
        source: '/jobos-api/:path*',
        destination: `${target}/:path*`,
      },
    ];
  },
};

module.exports = nextConfig;
