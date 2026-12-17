import type { Metadata } from 'next';
import './globals.css';
import { AppShell } from '@/components/AppShell';
import { ErrorBoundary } from '@/components/ErrorBoundary';

export const metadata: Metadata = {
  title: 'HI OPPA | Authentic Korean Products in Sri Lanka',
  description:
    'Official e-commerce destination by Hanguk Eco Trade Lanka (Pvt) Limited for authentic Korean skincare, K-Beauty, K-Food ramyun, K-Lifestyle, and K-Goods in Sri Lanka.',
  openGraph: {
    title: 'HI OPPA | Authentic Korean Products in Sri Lanka',
    description:
      'Official e-commerce destination by Hanguk Eco Trade Lanka (Pvt) Limited for authentic Korean skincare, K-Beauty, K-Food ramyun, K-Lifestyle, and K-Goods in Sri Lanka.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'HI OPPA | Authentic Korean Products in Sri Lanka',
    description:
      'Official e-commerce destination by Hanguk Eco Trade Lanka (Pvt) Limited for authentic Korean skincare, K-Beauty, K-Food ramyun, K-Lifestyle, and K-Goods in Sri Lanka.',
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Lora:ital,wght@0,400;0,600;0,700;1,400&family=Montserrat:wght@500;600;700;800&family=Noto+Sans+Sinhala:wght@400;500;600;700&family=Noto+Serif+KR:wght@400;600;700&family=Noto+Serif+Sinhala:wght@400;600;700&family=Playfair+Display:ital,wght@0,600;0,700;1,400&family=Plus+Jakarta+Sans:wght@500;600;700;800&display=swap"
        />
      </head>
      <body
        suppressHydrationWarning
        className="font-body bg-[#f5f7f5] text-[#171c18] antialiased selection:bg-[#81c784] selection:text-[#1b5e20]"
      >
        <ErrorBoundary>
          <AppShell>
            <div className="min-h-screen flex flex-col">{children}</div>
          </AppShell>
        </ErrorBoundary>
      </body>
    </html>
  );
}
