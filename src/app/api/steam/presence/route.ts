import { NextRequest, NextResponse } from 'next/server';
import type { SteamGamePresence } from '@/types';

// In-memory cache for 30s to prevent spamming Steam
const presenceCache = new Map<string, { data: SteamGamePresence; expires: number }>();

function extractTagValue(xml: string, tag: string): string | null {
  const cdataRegex = new RegExp(`<${tag}><!\\[CDATA\\[(.*?)\\]\\]><\\/${tag}>`, 'i');
  const cdataMatch = xml.match(cdataRegex);
  if (cdataMatch && cdataMatch[1]) return cdataMatch[1].trim();

  const standardRegex = new RegExp(`<${tag}>([^<]+)<\\/${tag}>`, 'i');
  const match = xml.match(standardRegex);
  return match && match[1] ? match[1].trim() : null;
}

function normalizeSteamInput(input: string): { type: 'profiles' | 'id'; value: string } {
  let cleaned = input.trim();
  // Strip trailing slashes and queries
  cleaned = cleaned.replace(/\/+$/, '').split('?')[0];

  // If full URL:
  if (cleaned.includes('steamcommunity.com/profiles/')) {
    const parts = cleaned.split('steamcommunity.com/profiles/');
    return { type: 'profiles', value: parts[1].replace('/', '') };
  }
  if (cleaned.includes('steamcommunity.com/id/')) {
    const parts = cleaned.split('steamcommunity.com/id/');
    return { type: 'id', value: parts[1].replace('/', '') };
  }

  // If numeric and 17 digits -> Steam64 ID
  if (/^\d{17}$/.test(cleaned)) {
    return { type: 'profiles', value: cleaned };
  }

  // Otherwise assume custom vanity URL
  return { type: 'id', value: cleaned };
}

async function fetchSteamPresence(input: string): Promise<SteamGamePresence> {
  const normalized = normalizeSteamInput(input);
  const cacheKey = `${normalized.type}:${normalized.value}`;
  const cached = presenceCache.get(cacheKey);

  if (cached && cached.expires > Date.now()) {
    return cached.data;
  }

  const steamXmlUrl = `https://steamcommunity.com/${normalized.type}/${encodeURIComponent(normalized.value)}/?xml=1`;

  try {
    const res = await fetch(steamXmlUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Accept': 'text/xml,application/xml',
      },
      next: { revalidate: 30 },
    });

    if (!res.ok) {
      throw new Error(`Steam response error: ${res.status}`);
    }

    const xml = await res.text();

    const onlineState = extractTagValue(xml, 'onlineState');
    const gameExtraInfo = extractTagValue(xml, 'gameExtraInfo');
    const stateMessage = extractTagValue(xml, 'stateMessage')?.replace(/<br\s*\/?>/gi, ' - ');
    const gameLink = extractTagValue(xml, 'gameLink');
    const gameIcon = extractTagValue(xml, 'gameIcon');
    const gameLogo = extractTagValue(xml, 'gameLogo');
    const serverIp = extractTagValue(xml, 'gameServerIP');
    const personaName = extractTagValue(xml, 'steamID');
    const customURL = extractTagValue(xml, 'customURL');
    const steamID64 = extractTagValue(xml, 'steamID64') || (normalized.type === 'profiles' ? normalized.value : '');

    // Extract App ID from gameLink (e.g. https://store.steampowered.com/app/730)
    let gameId: string | undefined;
    if (gameLink) {
      const appMatch = gameLink.match(/\/app\/(\d+)/);
      if (appMatch) gameId = appMatch[1];
    }

    const isPlaying = onlineState === 'in-game' || !!gameExtraInfo;
    const gameHeaderUrl = gameId ? `https://cdn.akamai.steamstatic.com/steam/apps/${gameId}/header.jpg` : undefined;

    const profileUrl = customURL
      ? `https://steamcommunity.com/id/${customURL}`
      : steamID64
      ? `https://steamcommunity.com/profiles/${steamID64}`
      : `https://steamcommunity.com/${normalized.type}/${normalized.value}`;

    const presence: SteamGamePresence = {
      isPlaying,
      gameName: gameExtraInfo || undefined,
      gameId: gameId || undefined,
      gameHeaderUrl,
      gameLogoUrl: gameLogo || undefined,
      gameIconUrl: gameIcon || undefined,
      serverIp: serverIp || undefined,
      personaName: personaName || undefined,
      profileUrl,
      stateMessage: stateMessage || undefined,
      lastUpdated: Date.now(),
    };

    presenceCache.set(cacheKey, { data: presence, expires: Date.now() + 30000 });
    return presence;
  } catch (error) {
    console.error('Steam presence fetch failed:', error);
    const fallback: SteamGamePresence = {
      isPlaying: false,
      lastUpdated: Date.now(),
    };
    presenceCache.set(cacheKey, { data: fallback, expires: Date.now() + 15000 });
    return fallback;
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();

    // Batch query support
    if (Array.isArray(body.steamIds)) {
      const results: Record<string, SteamGamePresence> = {};
      await Promise.all(
        body.steamIds.slice(0, 30).map(async (id: string) => {
          if (id && typeof id === 'string') {
            results[id] = await fetchSteamPresence(id);
          }
        })
      );
      return NextResponse.json({ presences: results });
    }

    // Single query support
    const steamId = body.steamId;
    if (!steamId || typeof steamId !== 'string') {
      return NextResponse.json({ error: 'Geçersiz Steam ID' }, { status: 400 });
    }

    const presence = await fetchSteamPresence(steamId);
    return NextResponse.json(presence);
  } catch (err: any) {
    console.error('Steam API error:', err);
    return NextResponse.json({ error: 'Sunucu hatası' }, { status: 500 });
  }
}
