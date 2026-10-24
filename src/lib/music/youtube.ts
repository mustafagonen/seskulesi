import { Innertube } from 'youtubei.js';
import type { MusicSearchHit } from './types';
import { MAX_PLAYLIST_TRACKS, MAX_SEARCH_RESULTS } from './types';

let clientPromise: Promise<Innertube> | null = null;

/** YouTube.com ile aynı Innertube oturumu (TR arayüz / bölge). */
function getClient(): Promise<Innertube> {
  if (!clientPromise) {
    clientPromise = Innertube.create({
      generate_session_locally: true,
      retrieve_player: false,
      lang: 'tr',
      location: 'TR',
    }).catch((err: unknown) => {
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

function hitFromUnknown(item: unknown): MusicSearchHit | null {
  if (!item || typeof item !== 'object') return null;
  const rec = item as Record<string, unknown>;
  const type = typeof rec.type === 'string' ? rec.type : '';

  if (type === 'LockupView') {
    const contentType = String(rec.content_type || '');
    if (contentType && contentType !== 'VIDEO' && contentType !== 'SHORT') return null;
    const videoId = typeof rec.content_id === 'string' && VIDEO_ID_RE.test(rec.content_id) ? rec.content_id : '';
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

  const videoId =
    (typeof rec.video_id === 'string' && VIDEO_ID_RE.test(rec.video_id) && rec.video_id) ||
    (typeof rec.id === 'string' && VIDEO_ID_RE.test(rec.id) && rec.id) ||
    '';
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

/** YouTube arama sayfasıyla aynı sonuçlar (video + short, canlı hariç). */
export async function searchYouTube(query: string, limit = MAX_SEARCH_RESULTS): Promise<MusicSearchHit[]> {
  const yt = await getClient();
  const search = await yt.search(query, { type: 'video' });
  const hits: MusicSearchHit[] = [];
  const seen = new Set<string>();

  for (const item of search.videos) {
    const hit = hitFromUnknown(item);
    if (!hit || seen.has(hit.videoId)) continue;
    seen.add(hit.videoId);
    hits.push(hit);
    if (hits.length >= limit) break;
  }

  if (hits.length < limit) {
    for (const item of search.results) {
      const hit = hitFromUnknown(item);
      if (!hit || seen.has(hit.videoId)) continue;
      seen.add(hit.videoId);
      hits.push(hit);
      if (hits.length >= limit) break;
    }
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
  const hits: MusicSearchHit[] = [];
  for (const item of playlist.videos) {
    const hit = hitFromUnknown(item);
    if (!hit) continue;
    hits.push(hit);
    if (hits.length >= limit) break;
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
