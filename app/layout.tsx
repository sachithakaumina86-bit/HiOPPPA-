import type { Metadata } from 'next';
import { Inter, Noto_Serif_KR, Plus_Jakarta_Sans } from 'next/font/google';
import './globals.css';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { StoreProvider } from '@/components/StoreContext';
import { Header } from '@/components/Header';
import { Footer } from '@/components/Footer';
import { CartDrawer } from '@/components/CartDrawer';
import { QuickViewModal } from '@/components/QuickViewModal';

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['500', '600', '700', '800'],
  variable: '--font-plus-jakarta',
  display: 'swap',
});

const inter = Inter({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-inter',
  display: 'swap',
});

const notoSerifKr = Noto_Serif_KR({
  subsets: ['latin'],
  weight: ['400', '600', '700'],
  variable: '--font-noto-serif-kr',
  display: 'swap',
});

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
    <html
      lang="en"
      className={`${plusJakarta.variable} ${inter.variable} ${notoSerifKr.variable}`}
    >
      <body
        suppressHydrationWarning
        className="font-body bg-[#f5f7f5] text-[#171c18] antialiased selection:bg-[#81c784] selection:text-[#1b5e20]"
      >
        <ErrorBoundary>
          <StoreProvider>
            <div className="min-h-screen flex flex-col">
              <Header />
              <main className="flex-1">{children}</main>
              <Footer />
            </div>
            <CartDrawer />
            <QuickViewModal />
          </StoreProvider>
        </ErrorBoundary>
      </body>
    </html>
  );
}
