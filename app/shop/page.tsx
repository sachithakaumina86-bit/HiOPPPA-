import type { Metadata } from 'next';
import { CatalogBrowser } from '@/components/CatalogBrowser';

export const metadata: Metadata = {
  title: 'Shop All Korean Products | HI OPPA Sri Lanka',
  description:
    'Browse authentic Korean skincare, K-Beauty clinical serums, spicy ramyun, and lifestyle imports delivered across Sri Lanka.',
};

export default async function ShopPage({
  searchParams,
}: {
  searchParams: Promise<{ collection?: string; q?: string }>;
}) {
  const params = await searchParams;
  const col =
    params.collection === 'new' ||
    params.collection === 'bestsellers' ||
    params.collection === 'offers'
      ? params.collection
      : 'all';

  return (
    <CatalogBrowser
      key={`${col}-${params.q || ''}`}
      title="Curated Catalogue & Direct Imports"
      subtitle="Explore authentic Korean dermatological skincare, cult-favorite spicy ramyun, functional wellness foods, and daily essentials directly sourced via Hanguk Eco Trade compliance."
      breadcrumbLabel="Shop All Products"
      initialCollection={col}
      initialQuery={params.q || ''}
    />
  );
}
