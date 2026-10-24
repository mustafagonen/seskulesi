import { ClientType, Innertube } from 'youtubei.js';
import type { MusicSearchHit } from './types';
import { MAX_PLAYLIST_TRACKS, MAX_SEARCH_RESULTS } from './types';

let clientPromise: Promise<Innertube> | null = null;

function sessionOptions(extra: Record<string, unknown> = {}) {
  return {
    generate_session_locally: true,
    retrieve_player: false,
    lang: 'tr',
    location: 'TR',
    enable_safety_mode: false,
    ...extra,
  };
}

/** YouTube.com ile aynı Innertube oturumu (TR arayüz / bölge). */
function getClient(): Promise<Innertube> {
  if (!clientPromise) {
    clientPromise = Innertube.create(sessionOptions()).catch((err: unknown) => {
      clientPromise = null;
      throw err;
    });
  }
  return clientPromise;
}

function asText(value: unknown): string {
  if (!value) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'object') {
    const rec = value as { text?: unknown; toString?: () => string };
    if (typeof rec.text === 'string') return rec.text;
    if (typeof rec.toString === 'function') {
      const s = rec.toString();
      if (s && s !== '[object Object]') return s;
    }
  }
  return '';
}

function formatDuration(seconds: number): string {
  if (!seconds || seconds < 0 || !Number.isFinite(seconds)) return '';
  const s = Math.floor(seconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
  return `${m}:${String(sec).padStart(2, '0')}`;
}

function parseDurationText(text: string): number {
  const parts = text.split(':').map(p => Number(p));
  if (parts.some(n => !Number.isFinite(n))) return 0;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return 0;
}

function thumbnailFor(videoId: string, url?: string): string {
  if (url && url.startsWith('http')) return url;
  return `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
}

const VIDEO_ID_RE = /^[a-zA-Z0-9_-]{11}$/;

export function extractYouTubeVideoId(input: string): string | null {
  const raw = input.trim();
  if (VIDEO_ID_RE.test(raw)) return raw;
  try {
    const url = new URL(raw.startsWith('http') ? raw : `https://${raw}`);
    const host = url.hostname.replace(/^www\./, '');
    if (host === 'youtu.be') {
      const id = url.pathname.split('/').filter(Boolean)[0];
      return id && VIDEO_ID_RE.test(id) ? id : null;
    }
    if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'music.youtube.com') {
      if (url.pathname.startsWith('/shorts/') || url.pathname.startsWith('/embed/') || url.pathname.startsWith('/live/')) {
        const id = url.pathname.split('/')[2];
        return id && VIDEO_ID_RE.test(id) ? id : null;
      }
      const v = url.searchParams.get('v');
      if (v && VIDEO_ID_RE.test(v)) return v;
    }
  } catch {
    return null;
  }
  return null;
}

export function extractYouTubePlaylistId(input: string): string | null {
  try {
    const url = new URL(input.trim().startsWith('http') ? input.trim() : `https://${input.trim()}`);
    const host = url.hostname.replace(/^www\./, '');
    if (!host.endsWith('youtube.com') && host !== 'youtu.be' && host !== 'music.youtube.com') return null;
    const list = url.searchParams.get('list');
    if (list && list.length >= 10 && !list.startsWith('RD')) return list;
  } catch {
    return null;
  }
  return null;
}

function asVideoId(value: unknown): string {
  return typeof value === 'string' && VIDEO_ID_RE.test(value) ? value : '';
}

function videoIdFrom(rec: Record<string, unknown>): string {
  const endpoint = rec.endpoint as { payload?: Record<string, unknown> } | undefined;
  const nested = rec.id as { video_id?: unknown } | string | undefined;
  return (
    asVideoId(rec.video_id) ||
    asVideoId(rec.content_id) ||
    asVideoId(rec.id) ||
    asVideoId(endpoint?.payload?.video_id) ||
    asVideoId(endpoint?.payload?.videoId) ||
    asVideoId(typeof nested === 'object' ? nested?.video_id : undefined)
  );
}

function collectHits(items: Iterable<unknown> | undefined, limit: number, seen = new Set<string>()): MusicSearchHit[] {
  const hits: MusicSearchHit[] = [];
  if (!items) return hits;
  for (const item of items) {
    const hit = hitFromUnknown(item);
    if (!hit || seen.has(hit.videoId)) continue;
    seen.add(hit.videoId);
    hits.push(hit);
    if (hits.length >= limit) break;
  }
  return hits;
}

function collectHitsDeep(root: unknown, limit: number): MusicSearchHit[] {
  const seen = new Set<string>();
  const hits: MusicSearchHit[] = [];
  const visit = (node: unknown, depth: number) => {
    if (!node || hits.length >= limit || depth > 6) return;
    if (Array.isArray(node)) {
      for (const item of node) visit(item, depth + 1);
      return;
    }
    if (typeof node !== 'object') return;
    const rec = node as Record<string, unknown>;
    const hit = hitFromUnknown(node);
    if (hit && !seen.has(hit.videoId)) {
      seen.add(hit.videoId);
      hits.push(hit);
    }
    for (const key of ['contents', 'items', 'videos', 'results']) {
      if (rec[key]) visit(rec[key], depth + 1);
    }
    const songs = rec.songs as { contents?: unknown } | unknown[] | undefined;
    if (Array.isArray(songs)) visit(songs, depth + 1);
    else if (songs && typeof songs === 'object') visit(songs.contents, depth + 1);
  };
  visit(root, 0);
  return hits;
}

function hitsFromSearch(search: { videos?: Iterable<unknown>; results?: Iterable<unknown> }, limit: number): MusicSearchHit[] {
  const seen = new Set<string>();
  const hits = collectHits(search.videos, limit, seen);
  if (hits.length < limit) hits.push(...collectHits(search.results, limit - hits.length, seen));
  return hits;
}

function isAgeGated(search: { results?: Iterable<unknown> } | null | undefined): boolean {
  if (!search?.results) return false;
  for (const item of search.results) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const title = asText(rec.title);
    if (rec.type === 'BackgroundPromo') return true;
    if (/yaşınızı onaylayın|confirm your age|age-restricted/i.test(title)) return true;
  }
  return false;
}

function hitFromUnknown(item: unknown): MusicSearchHit | null {
  if (!item || typeof item !== 'object') return null;
  const rec = item as Record<string, unknown>;
  const type = typeof rec.type === 'string' ? rec.type : '';

  if (type === 'MusicResponsiveListItem') {
    const itemType = typeof rec.item_type === 'string' ? rec.item_type : '';
    if (itemType && !['song', 'video', 'non_music_track', 'unknown'].includes(itemType)) return null;
    const videoId = asVideoId(rec.id) || videoIdFrom(rec);
    if (!videoId) return null;
    const artists = Array.isArray(rec.artists)
      ? rec.artists.map((a) => asText((a as { name?: unknown })?.name)).filter(Boolean).join(', ')
      : '';
    const duration = rec.duration as { text?: string; seconds?: number } | undefined;
    const seconds = duration?.seconds || parseDurationText(duration?.text || '');
    return {
      videoId,
      title: asText(rec.title) || 'YouTube videosu',
      channel: artists || asText((rec.author as { name?: unknown } | undefined)?.name),
      thumbnail: thumbnailFor(videoId),
      durationSec: seconds,
      durationText: duration?.text || formatDuration(seconds),
    };
  }

  if (type === 'LockupView') {
    const contentType = String(rec.content_type || '');
    if (contentType && contentType !== 'VIDEO' && contentType !== 'SHORT') return null;
    const videoId = videoIdFrom(rec);
    if (!videoId) return null;
    const meta = rec.metadata as { title?: unknown } | null;
    const duration = rec.duration as { text?: string; seconds?: number } | undefined;
    const seconds = duration?.seconds || parseDurationText(duration?.text || '');
    return {
      videoId,
      title: asText(meta?.title) || 'YouTube videosu',
      channel: '',
      thumbnail: thumbnailFor(videoId),
      durationSec: seconds,
      durationText: duration?.text || formatDuration(seconds),
    };
  }

  const videoId = videoIdFrom(rec);
  if (!videoId) return null;

  const isLive = rec.is_live === true;
  const isUpcoming = rec.is_upcoming === true;
  if (isLive || isUpcoming) return null;

  const duration = rec.duration as { text?: string; seconds?: number } | undefined;
  const seconds = duration?.seconds || parseDurationText(asText(rec.length_text) || duration?.text || '');
  const thumb =
    (rec.best_thumbnail as { url?: string } | undefined)?.url ||
    (Array.isArray(rec.thumbnails) ? (rec.thumbnails[0] as { url?: string } | undefined)?.url : undefined);

  return {
    videoId,
    title: asText(rec.title) || 'YouTube videosu',
    channel: asText((rec.author as { name?: unknown } | undefined)?.name) || asText(rec.author),
    thumbnail: thumbnailFor(videoId, thumb),
    durationSec: seconds,
    durationText: duration?.text || formatDuration(seconds),
  };
}

async function searchMusic(query: string, limit: number): Promise<MusicSearchHit[]> {
  const yt = await getClient();
  try {
    const music = await yt.music.search(query);
    const hits = collectHitsDeep(music, limit);
    if (hits.length) return hits;
  } catch {
    // YouTube Music istemcisine düş
  }

  try {
    const musicYt = await Innertube.create(sessionOptions({ client_type: ClientType.MUSIC }));
    const search = await musicYt.search(query);
    const hits = hitsFromSearch(search, limit);
    if (hits.length) return hits;
    return collectHitsDeep(search, limit);
  } catch {
    return [];
  }
}

async function searchOnce(query: string, limit: number): Promise<MusicSearchHit[]> {
  const yt = await getClient();
  const typed = await yt.search(query, { type: 'video' });
  if (!isAgeGated(typed)) {
    const hits = hitsFromSearch(typed, limit);
    if (hits.length) return hits;
    const open = await yt.search(query);
    if (!isAgeGated(open)) {
      const openHits = hitsFromSearch(open, limit);
      if (openHits.length) return openHits;
    }
  }
  return searchMusic(query, limit);
}

/** YouTube arama sayfasıyla aynı sonuçlar (video + short, canlı hariç). */
export async function searchYouTube(query: string, limit = MAX_SEARCH_RESULTS): Promise<MusicSearchHit[]> {
  let hits = await searchOnce(query, limit);
  if (hits.length === 0) {
    clientPromise = null;
    hits = await searchOnce(query, limit);
  }
  return hits;
}

export async function getYouTubeVideo(videoId: string): Promise<MusicSearchHit> {
  const yt = await getClient();
  const info = await yt.getBasicInfo(videoId);
  const basic = info.basic_info;
  const id = basic.id || videoId;
  const seconds = Number(basic.duration) || 0;
  const thumb = basic.thumbnail?.[0]?.url;
  return {
    videoId: id,
    title: basic.title || 'YouTube videosu',
    channel: basic.author || '',
    thumbnail: thumbnailFor(id, thumb),
    durationSec: seconds,
    durationText: formatDuration(seconds),
  };
}

export async function getYouTubePlaylist(playlistId: string, limit = MAX_PLAYLIST_TRACKS): Promise<MusicSearchHit[]> {
  const yt = await getClient();
  const playlist = await yt.getPlaylist(playlistId);
  let hits = collectHits(playlist.videos, limit);
  if (hits.length === 0) {
    clientPromise = null;
    const retry = await getClient();
    const again = await retry.getPlaylist(playlistId);
    hits = collectHits(again.videos, limit);
  }
  return hits;
}

export async function resolvePlayQuery(query: string): Promise<{ hits: MusicSearchHit[]; source: 'url' | 'playlist' | 'search' }> {
  const playlistId = extractYouTubePlaylistId(query);
  const videoId = extractYouTubeVideoId(query);

  if (playlistId && !videoId) {
    const hits = await getYouTubePlaylist(playlistId);
    return { hits, source: 'playlist' };
  }

  if (videoId) {
    const hit = await getYouTubeVideo(videoId);
    return { hits: [hit], source: 'url' };
  }

  const hits = await searchYouTube(query, 1);
  return { hits, source: 'search' };
}

export function formatSearchList(query: string, results: MusicSearchHit[]): string {
  if (results.length === 0) return `YouTube'da **${query}** için sonuç yok.`;
  const lines = results.map((r, i) => {
    const dur = r.durationText ? ` · ${r.durationText}` : '';
    const ch = r.channel ? ` — ${r.channel}` : '';
    return `**${i + 1}.** ${r.title}${ch}${dur}`;
  });
  return `**YouTube:** ${query}\n${lines.join('\n')}\n\`!play 1\` … \`!play ${results.length}\` ile seç.`;
}
