import { MetadataRoute } from 'next';

export default function sitemap(): MetadataRoute.Sitemap {
  const baseUrl = 'https://seskulesi.netlify.app';

  // Ana rotalarımız
  const routes = [
    '',
    '/lobby',
    '/login',
    '/register'
  ].map((route) => ({
    url: `${baseUrl}${route}`,
    lastModified: new Date(),
    changeFrequency: 'daily' as const,
    priority: route === '' ? 1 : 0.8,
  }));

  // Buraya ileride dinamik olarak tüm herkese açık "Towers" (Kuleler) sayfaları da eklenebilir.
  // Örneğin veritabanından çekilen açık kuleler için map() yordamıyla /tower/[id] sitemap nesneleri basılabilir.
  // Şimdilik statik sayfalarımızı örümceklere teslim ediyoruz.

  return routes;
}
