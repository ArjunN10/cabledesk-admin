import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Digital Cable Vision',
    short_name: 'Digital Cable',
    description: 'Digital Cable Vision — Next-Gen Cable TV & High-Speed Broadband Platform, owned and operated by Rajesh N, located in Puthukode.',
    start_url: '/',
    id: '/',
    display: 'standalone',
    background_color: '#0A0F1D',
    theme_color: '#0A0F1D',
    orientation: 'any',
    scope: '/',
    icons: [
      {
        src: '/icons/icon-192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/icons/icon-maskable-192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'maskable',
      },
      {
        src: '/icons/icon-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/icons/icon-maskable-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
      {
        src: '/icons/icon.svg',
        sizes: 'any',
        type: 'image/svg+xml',
      },
    ],
    categories: ['business', 'productivity', 'utilities'],
    shortcuts: [
      {
        name: 'Field Collection App',
        short_name: 'Agent App',
        description: 'Digital Cable Vision mobile collections and receipt printing for field agents',
        url: '/agent',
        icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }],
      },
      {
        name: 'Subscriber Directory',
        short_name: 'Subscribers',
        description: 'View Digital Cable Vision client accounts, connections and balances',
        url: '/clients',
        icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }],
      },
      {
        name: 'Accounts & Revenue',
        short_name: 'Reports',
        description: 'Financial ledger statements and collections telemetry',
        url: '/reports',
        icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }],
      },
    ],
  };
}
