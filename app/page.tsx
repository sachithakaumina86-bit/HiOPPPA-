import type { Metadata } from 'next';
import { HomeShowcase } from '@/components/HomeShowcase';
import { COMPANY_INFO } from '@/lib/catalog';

export const metadata: Metadata = {
  title: 'HI OPPA | Authentic Korean Products, K-Beauty & K-Food in Sri Lanka',
  description:
    'Shop authentic Korean skincare, K-Beauty clinical serums, spicy ramyun, and Seoul lifestyle goods delivered across Sri Lanka by Hanguk Eco Trade Lanka (Pvt) Limited.',
};

export default function HomePage() {
  const organizationJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: COMPANY_INFO.brandName,
    legalName: COMPANY_INFO.legalEntity,
    description:
      'Sri Lankan e-commerce destination for authentic Korean imported K-Beauty, K-Food, K-Lifestyle, and K-Goods.',
    telephone: COMPANY_INFO.companyHotline,
    contactPoint: [
      {
        '@type': 'ContactPoint',
        contactType: 'Company Hotline',
        telephone: COMPANY_INFO.companyHotline,
        areaServed: 'LK',
      },
      {
        '@type': 'ContactPoint',
        contactType: 'Korean Owner',
        telephone: COMPANY_INFO.koreanOwnerPhone,
        areaServed: 'LK',
      },
      {
        '@type': 'ContactPoint',
        contactType: 'WhatsApp',
        telephone: COMPANY_INFO.whatsappDisplay,
        areaServed: 'LK',
      },
    ],
    address: {
      '@type': 'PostalAddress',
      addressLocality: 'Matara',
      addressRegion: 'Southern Province',
      addressCountry: 'LK',
    },
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(organizationJsonLd).replace(/</g, '\\u003c'),
        }}
      />
      <HomeShowcase />
    </>
  );
}
