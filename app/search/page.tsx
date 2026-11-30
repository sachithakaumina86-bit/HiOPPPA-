import type { Metadata } from 'next';
import { CatalogBrowser } from '@/components/CatalogBrowser';

export const metadata: Metadata = {
  title: 'Search Korean Products | HI OPPA',
  description: 'Search authentic Korean beauty, skincare, spicy ramyun, and lifestyle products.',
};

export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const params = await searchParams;
  const q = (params.q || '').trim();

  return (
    <CatalogBrowser
      key={q}
      title={q ? `Search Results for "${q}"` : 'Search Korean Catalogue'}
      subtitle="Matching Korean beauty, ramyun, and lifestyle items imported for Sri Lanka."
      breadcrumbLabel="Search"
      initialQuery={q}
    />
  );
}
