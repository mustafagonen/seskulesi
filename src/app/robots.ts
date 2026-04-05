import { MetadataRoute } from 'next';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: '*',
      allow: '/',
      disallow: ['/messages/', '/api/', '/_next/'],
    },
    sitemap: 'https://seskulesi.netlify.app/sitemap.xml',
  };
}
