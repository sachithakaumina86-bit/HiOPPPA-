import type { MetadataRoute } from 'next';

export default function robots(): MetadataRoute.Robots {
  const baseUrl = process.env.APP_URL || 'https://hioppa.lk';
  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        disallow: [
          '/api/',
          '/admin/',
          '/owner',
          '/director',
          '/web',
          '/Management',
          '/management',
          '/dashboard-selection',
        ],
      },
    ],
    sitemap: `${baseUrl}/sitemap.xml`,
  };
}
