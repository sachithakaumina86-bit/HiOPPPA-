import type { Metadata } from 'next';
import { ProductDetailClient } from '@/components/ProductDetailClient';
import { getProductBySlug, PRODUCTS } from '@/lib/catalog';

export function generateStaticParams() {
  return PRODUCTS.map((p) => ({ slug: p.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const product = getProductBySlug(slug);
  if (!product) {
    return {
      title: `${slug.replace(/-/g, ' ')} | HI OPPA`,
      description: 'Authentic South Korean product imported for Sri Lanka by HI OPPA.',
    };
  }
  return {
    title: product.seoTitle || `${product.name} | ${product.brand} — HI OPPA`,
    description: product.seoDescription || product.shortDescription,
  };
}

export default async function ProductPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const product = getProductBySlug(slug);

  const productJsonLd = product
    ? {
        '@context': 'https://schema.org',
        '@type': 'Product',
        name: product.name,
        sku: product.sku,
        brand: {
          '@type': 'Brand',
          name: product.brand,
        },
        description: product.description,
        offers: {
          '@type': 'Offer',
          priceCurrency: 'LKR',
          price: product.priceLkr,
          availability:
            product.availabilityStatus !== 'out_of_stock'
              ? 'https://schema.org/InStock'
              : 'https://schema.org/OutOfStock',
        },
      }
    : null;

  return (
    <>
      {productJsonLd && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(productJsonLd).replace(/</g, '\\u003c'),
          }}
        />
      )}
      <ProductDetailClient slug={slug} product={product} />
    </>
  );
}
