import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  transpilePackages: ['@dht/ui', '@dht/types'],
};

export default nextConfig;
