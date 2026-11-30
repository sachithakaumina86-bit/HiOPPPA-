import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { CatalogBrowser } from '@/components/CatalogBrowser';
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
    return { title: 'Category Not Found | HI OPPA' };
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
  if (!category) {
    notFound();
  }

  return (
    <CatalogBrowser
      title={`${category.name} — ${category.subtitle}`}
      subtitle={category.description}
      breadcrumbLabel={category.name}
      lockedCategory={category.slug}
    />
  );
}
