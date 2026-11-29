import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'CableDesk CRM',
    short_name: 'CableDesk',
    description: 'Next-Gen Cable TV & Internet Broadband Operator Platform',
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
        name: 'Field Agent App',
        short_name: 'Agent App',
        description: 'Quick collections and receipt printing for field agents',
        url: '/agent',
        icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }],
      },
      {
        name: 'Client Directory',
        short_name: 'Clients',
        description: 'View client accounts, lines and balances',
        url: '/clients',
        icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }],
      },
      {
        name: 'Reports & Revenue',
        short_name: 'Reports',
        description: 'Ledger statements and collections analytics',
        url: '/reports',
        icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }],
      },
    ],
  };
}
