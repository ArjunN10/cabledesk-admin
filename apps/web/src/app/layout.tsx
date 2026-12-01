import type { Metadata, Viewport } from 'next';
import { Inter } from 'next/font/google';
import { ThemeProvider } from 'next-themes';
import { Toaster } from 'sonner';
import { QueryProvider } from '@/lib/query-client';
import { AuthProvider } from '@/lib/auth-context';
import { BrandProvider } from '@/lib/brand-context';
import { RegisterServiceWorker } from '@/components/RegisterServiceWorker';
import '@/styles/globals.css';

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-inter',
  display: 'swap',
  preload: true,
  fallback: ['system-ui', 'sans-serif'],
});

export const viewport: Viewport = {
  themeColor: '#0A0F1D',
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
};

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || 'https://cabledesk-admin.vercel.app'),
  applicationName: 'Digital Cable Vision',
  title: {
    default: 'Digital Cable Vision | Next-Gen Cable TV & Broadband Platform',
    template: '%s | Digital Cable Vision',
  },
  description:
    'Digital Cable Vision — Next-generation Cable TV & High-Speed Broadband operator platform, owned and operated by Rajesh N, located in Puthukode. Automated billing, instant digital receipts, and subscriber management.',
  manifest: '/manifest.webmanifest',
  authors: [{ name: 'Rajesh N' }],
  creator: 'Rajesh N',
  publisher: 'Digital Cable Vision',
  keywords: [
    'Digital Cable Vision',
    'Rajesh N',
    'Puthukode',
    'Digital Cable Vision Puthukode',
    'Cable TV Puthukode',
    'Broadband Internet Puthukode',
    'Asianet Digital Cable Puthukode',
    'Kerala Cable Operator',
    'Fiber Broadband Operator Platform',
  ],
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'Digital Cable Vision',
  },
  formatDetection: {
    telephone: false,
  },
  openGraph: {
    type: 'website',
    locale: 'en_IN',
    siteName: 'Digital Cable Vision',
    title: 'Digital Cable Vision — Owned & Operated by Rajesh N, Puthukode',
    description:
      'Next-generation Cable TV & High-Speed Broadband platform owned and operated by Rajesh N, located in Puthukode.',
    images: [
      {
        url: '/icons/icon-512.png',
        width: 512,
        height: 512,
        alt: 'Digital Cable Vision — Puthukode',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Digital Cable Vision | Owned & Operated by Rajesh N',
    description: 'Next-generation Cable TV & Broadband platform in Puthukode, owned and operated by Rajesh N.',
    images: ['/icons/icon-512.png'],
  },
  other: {
    'geo.region': 'IN-KL',
    'geo.placename': 'Puthukode',
  },
  icons: {
    icon: [
      { url: '/favicon.ico', sizes: '48x48' },
      { url: '/icons/icon.svg', type: 'image/svg+xml' },
      { url: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { url: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
    ],
    apple: [
      { url: '/icons/apple-touch-icon.png', sizes: '180x180', type: 'image/png' },
    ],
  },
  robots: {
    index: true,
    follow: true,
  },
};

const jsonLd = {
  '@context': 'https://schema.org',
  '@type': ['LocalBusiness', 'TelevisionStation'],
  name: 'Digital Cable Vision',
  alternateName: 'DCV Puthukode',
  description:
    'Digital Cable Vision is a next-generation Cable TV & High-Speed Broadband Internet provider owned and operated by Rajesh N, located in Puthukode.',
  founder: {
    '@type': 'Person',
    name: 'Rajesh N',
    jobTitle: 'Owner & Operator',
  },
  address: {
    '@type': 'PostalAddress',
    addressLocality: 'Puthukode',
    addressRegion: 'Kerala',
    addressCountry: 'IN',
  },
  areaServed: 'Puthukode',
  priceRange: '₹₹',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning className={inter.variable}>
      <body suppressHydrationWarning className="min-h-screen bg-background text-foreground font-sans antialiased transition-colors duration-300">
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c'),
          }}
        />
        <RegisterServiceWorker />
        <ThemeProvider
          attribute="class"
          defaultTheme="dark"
          enableSystem={false}
          disableTransitionOnChange
        >
          <QueryProvider>
            <BrandProvider>
              <AuthProvider>
                {children}
              </AuthProvider>
            </BrandProvider>
            <Toaster
              position="top-right"
              richColors
              closeButton
              toastOptions={{
                classNames: {
                  toast: 'glass',
                },
              }}
            />
          </QueryProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
