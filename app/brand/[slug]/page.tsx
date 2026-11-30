import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { CatalogBrowser } from '@/components/CatalogBrowser';
import { BRANDS, getBrandBySlug } from '@/lib/catalog';

export function generateStaticParams() {
  return BRANDS.map((b) => ({ slug: b.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const brand = getBrandBySlug(slug);
  if (!brand) {
    return { title: 'Brand Not Found | HI OPPA' };
  }
  return {
    title: `${brand.name} (${brand.tagline}) | HI OPPA`,
    description: brand.description,
  };
}

export default async function BrandPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const brand = getBrandBySlug(slug);
  if (!brand) {
    notFound();
  }

  return (
    <CatalogBrowser
      title={`${brand.name} — ${brand.tagline}`}
      subtitle={`${brand.description} (${brand.countryOrigin})`}
      breadcrumbLabel={brand.name}
      lockedBrandSlug={brand.slug}
    />
  );
}
