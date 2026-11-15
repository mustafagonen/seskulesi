import type { SteamGamePresence } from '@/types';

export async function getSteamPresence(steamId: string, recent = false): Promise<SteamGamePresence | null> {
  if (!steamId || !steamId.trim()) return null;
  try {
    const res = await fetch('/api/steam/presence', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ steamId: steamId.trim(), recent }),
    });
    if (!res.ok) return null;
    return await res.json();
  } catch (err) {
    console.error('Error fetching Steam presence:', err);
    return null;
  }
}

export async function getBatchSteamPresence(steamIds: string[]): Promise<Record<string, SteamGamePresence>> {
  const filtered = steamIds.filter(id => !!id && id.trim().length > 0);
  if (filtered.length === 0) return {};

  try {
    const res = await fetch('/api/steam/presence', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ steamIds: filtered }),
    });
    if (!res.ok) return {};
    const data = await res.json();
    return data.presences || {};
  } catch (err) {
    console.error('Error fetching batch Steam presence:', err);
    return {};
  }
}
