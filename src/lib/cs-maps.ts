export const CS_MAPS = [
  { id: 'inferno', name: 'Inferno', image: '/maps/inferno.jpg' },
  { id: 'mirage', name: 'Mirage', image: '/maps/mirage.jpg' },
  { id: 'dust2', name: 'Dust II', image: '/maps/dust2.jpg' },
  { id: 'nuke', name: 'Nuke', image: '/maps/nuke.jpg' },
  { id: 'ancient', name: 'Ancient', image: '/maps/ancient.jpg' },
  { id: 'anubis', name: 'Anubis', image: '/maps/anubis.jpg' },
  { id: 'cache', name: 'Cache', image: '/maps/cache.jpg' },
] as const;

export type CsMapId = (typeof CS_MAPS)[number]['id'];

export function csMapById(id?: string | null) {
  return CS_MAPS.find((map) => map.id === id) ?? CS_MAPS[0];
}

/** Yeni oda: kullanılmayan haritalardan biri. Hepsi doluysa yine rastgele. */
export function pickCsMap(used: string[] = []): CsMapId {
  const free = CS_MAPS.filter((map) => !used.includes(map.id));
  const pool = free.length > 0 ? free : CS_MAPS;
  return pool[Math.floor(Math.random() * pool.length)].id;
}
