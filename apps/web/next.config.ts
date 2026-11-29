import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  typedRoutes: false,
  agentRules: false,
  images: {
    formats: ['image/avif', 'image/webp'],
  },
};

export default nextConfig;
