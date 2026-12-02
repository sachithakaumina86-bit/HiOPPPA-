import type { Metadata } from 'next';
import { DynamicBrandClient } from '@/components/DynamicRouteClients';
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
    return {
      title: `${slug.replace(/-/g, ' ').toUpperCase()} | HI OPPA`,
      description: 'Authentic Korean brands curated by HI OPPA Sri Lanka.',
    };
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

  return <DynamicBrandClient slug={slug} initialBrand={brand} />;
}
