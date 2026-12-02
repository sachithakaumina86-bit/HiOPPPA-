import type { Metadata } from 'next';
import { DynamicCategoryClient } from '@/components/DynamicRouteClients';
import { CATEGORIES, getCategoryBySlug } from '@/lib/catalog';

export function generateStaticParams() {
  return CATEGORIES.map((c) => ({ slug: c.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const category = getCategoryBySlug(slug);
  if (!category) {
    return {
      title: `${slug.replace(/-/g, ' ').toUpperCase()} | HI OPPA`,
      description: 'Explore authentic South Korean imports at HI OPPA Sri Lanka.',
    };
  }
  return {
    title: `${category.name} — ${category.subtitle} | HI OPPA`,
    description: category.description,
  };
}

export default async function CategoryPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const category = getCategoryBySlug(slug);

  return <DynamicCategoryClient slug={slug} initialCategory={category} />;
}
