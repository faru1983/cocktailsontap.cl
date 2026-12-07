import type { Metadata } from 'next';
import { Outfit } from 'next/font/google';
import Script from 'next/script';
import './globals.css';
import Navbar from '@/components/shared/Navbar';
import Footer from '@/components/shared/Footer';
import MetaPixel from '@/components/shared/MetaPixel';
import { SITE_URL, LOGO_URL, WHATSAPP_NUMBER } from '@/lib/config';

const outfit = Outfit({ subsets: ['latin'], weight: ['300', '400', '500', '600', '700', '800', '900'], variable: '--font-outfit' });

const googleSiteVerification = process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION?.trim();

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: 'Cocktails on Tap Chile | Bar Móvil y Barra Móvil Autoservicio para Eventos',
    template: '%s | Cocktails on Tap Chile',
  },
  description: 'Bar móvil y barra móvil autoservicio de tragos y cócteles para eventos en Santiago y Chile. Mojitos, Spritz, Pisco Sour y más sin filas ni bartender, con vasos, hielo y montaje.',
  keywords: [
    'bar movil',
    'barra movil',
    'barra movil eventos',
    'bar movil santiago',
    'barra de tragos para eventos',
    'barra de cocteles para eventos',
    'bartender para eventos',
    'barman para eventos',
    'barra libre eventos',
    'dispensador de cocteles',
    'barriles de cocteles',
  ],
  authors: [{ name: 'Cocktails on Tap Chile' }],
  robots: 'index, follow',
  alternates: {
    canonical: '/',
  },
  ...(googleSiteVerification ? { verification: { google: googleSiteVerification } } : {}),
  openGraph: {
    title: 'Cocktails on Tap Chile | Bar Móvil Autoservicio para Eventos',
    description: 'Barra móvil autoservicio de cócteles para matrimonios, cumpleaños y eventos en Santiago. Sin filas y con montaje incluido.',
    url: SITE_URL,
    siteName: 'Cocktails on Tap Chile',
    locale: 'es_CL',
    type: 'website',
    images: [{ url: LOGO_URL }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Cocktails on Tap Chile | Bar Móvil Autoservicio para Eventos',
    description: 'Barra móvil autoservicio de cócteles para matrimonios, cumpleaños y eventos en Santiago.',
    images: [LOGO_URL],
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'LocalBusiness',
        'name': 'Cocktails on Tap Chile',
        'description': 'Servicio de bar móvil y barra móvil autoservicio de tragos y cócteles (con y sin alcohol) para eventos en Santiago, además de barriles desechables de 5 litros con despacho a todo Chile.',
        'image': LOGO_URL,
        '@id': `${SITE_URL}/#organization`,
        'url': SITE_URL,
        'telephone': `+${WHATSAPP_NUMBER}`,
        'priceRange': '$$',
        'address': {
          '@type': 'PostalAddress',
          'addressLocality': 'Santiago',
          'addressRegion': 'Región Metropolitana',
          'addressCountry': 'CL',
        },
        'geo': {
          '@type': 'GeoCoordinates',
          'latitude': -33.4489,
          'longitude': -70.6693,
        },
        'areaServed': [
          {
            '@type': 'AdministrativeArea',
            'name': 'Región Metropolitana de Santiago',
          },
          {
            '@type': 'Country',
            'name': 'Chile',
          },
        ],
        'openingHoursSpecification': {
          '@type': 'OpeningHoursSpecification',
          'dayOfWeek': [
            'Monday',
            'Tuesday',
            'Wednesday',
            'Thursday',
            'Friday',
            'Saturday',
            'Sunday',
          ],
          'opens': '00:00',
          'closes': '23:59',
        },
        'hasOfferCatalog': {
          '@type': 'OfferCatalog',
          'name': 'Servicios de Barra Móvil y Barriles',
          'itemListElement': [
            {
              '@type': 'Offer',
              'itemOffered': {
                '@type': 'Service',
                'name': 'Bar Móvil Autoservicio para Eventos',
                'url': `${SITE_URL}/eventos`,
              },
            },
            {
              '@type': 'Offer',
              'itemOffered': {
                '@type': 'Service',
                'name': 'Barriles Desechables de Cócteles 5L',
                'url': `${SITE_URL}/barriles`,
              },
            },
          ],
        },
        'sameAs': [
          'https://instagram.com/cocktailsontap.chile',
          'https://facebook.com/CocktailsOnTapCL',
        ],
      },
    ],
  };

  return (
    <html lang="es" className={`${outfit.variable} scroll-smooth overflow-x-clip`}>
      <body className="font-sans text-brand-text bg-brand-bg antialiased overflow-x-clip">
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
        <Navbar />
        {children}
        <Footer />

        <MetaPixel />

        {/* Google Analytics */}
        <Script strategy="afterInteractive" src="https://www.googletagmanager.com/gtag/js?id=G-N4MLRD1LLD" />
        <Script id="ga" strategy="afterInteractive">{`
          window.dataLayer=window.dataLayer||[];
          function gtag(){dataLayer.push(arguments);}
          gtag('js',new Date());gtag('config','G-N4MLRD1LLD');
        `}</Script>
      </body>
    </html>
  );
}
