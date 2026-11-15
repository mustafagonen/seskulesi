import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase-admin';
import {
  emptyMusicState,
  elapsedSeconds,
  MAX_QUEUE,
  MUSIC_BOT_ID,
  MUSIC_BOT_NAME,
  MUSIC_STATE_COLLECTION,
  MUSIC_STATE_DOC,
  type MusicCommand,
  type MusicCommandResult,
  type MusicSearchHit,
  type MusicState,
  type MusicTrack,
} from './types';
import { MUSIC_HELP, parseMusicCommand } from './parse-command';
import { pickRandomTrack } from './random';
import { formatSearchList, resolvePlayQuery, searchYouTube } from './youtube';
import { isSuper } from '@/lib/roles';
import { loadSuperCommanders } from '@/lib/system-settings';

function stateRef(roomId: string) {
  return adminDb.collection('rooms').doc(roomId).collection(MUSIC_STATE_COLLECTION).doc(MUSIC_STATE_DOC);
}

function asState(data: FirebaseFirestore.DocumentData | undefined): MusicState {
  if (!data) return emptyMusicState();
  return {
    current: (data.current as MusicTrack | null) ?? null,
    queue: Array.isArray(data.queue) ? data.queue as MusicTrack[] : [],
    paused: !!data.paused,
    pausedAtSec: Number(data.pausedAtSec) || 0,
    startedAt: typeof data.startedAt === 'number' ? data.startedAt : null,
    version: Number(data.version) || 0,
    mutedForAll: !!data.mutedForAll,
    mutedForAllBy: typeof data.mutedForAllBy === 'string' ? data.mutedForAllBy : null,
    lastSearch: data.lastSearch ?? null,
  };
}

function toTrack(hit: MusicSearchHit, userId: string, userName: string): MusicTrack {
  return { ...hit, requestedById: userId, requestedByName: userName };
}

function startTrack(state: MusicState, track: MusicTrack): MusicState {
  return {
    ...state,
    current: track,
    paused: false,
    pausedAtSec: 0,
    startedAt: Date.now(),
    version: state.version + 1,
  };
}

function formatNowPlaying(state: MusicState): string {
  if (!state.current) return 'Şu an bir şey çalmıyor. `!play <şarkı>` ile başlat.';
  const t = state.current;
  const pos = Math.floor(elapsedSeconds(state));
  const posText = `${Math.floor(pos / 60)}:${String(pos % 60).padStart(2, '0')}`;
  const rest = t.durationText ? ` · ${posText} / ${t.durationText}` : '';
  const pause = state.paused ? ' (duraklatıldı)' : '';
  return `Şu an${pause}: **${t.title}**${t.channel ? ` — ${t.channel}` : ''}${rest}\nİsteyen: ${t.requestedByName}`;
}

function formatQueue(state: MusicState): string {
  if (!state.current && state.queue.length === 0) return 'Kuyruk boş.';
  const lines: string[] = [];
  if (state.current) lines.push(`▶ ${state.current.title}${state.current.durationText ? ` · ${state.current.durationText}` : ''}`);
  state.queue.forEach((t, i) => {
    lines.push(`${i + 1}. ${t.title}${t.durationText ? ` · ${t.durationText}` : ''} — ${t.requestedByName}`);
  });
  return `**Kuyruk** (${state.queue.length}/${MAX_QUEUE})\n${lines.join('\n')}`;
}

function statePayload(next: MusicState) {
  // serverNow, istemcilerin kendi saat kaymasını düşmesi için. Konum hesabı buna göre yapılır.
  return { ...next, serverNow: Date.now(), updatedAt: FieldValue.serverTimestamp() };
}

async function writeState(roomId: string, next: MusicState): Promise<void> {
  await stateRef(roomId).set(statePayload(next));
}

async function postReply(roomId: string, content: string): Promise<void> {
  await adminDb.collection('rooms').doc(roomId).collection('messages').add({
    roomId,
    senderId: MUSIC_BOT_ID,
    senderEmail: '',
    senderName: MUSIC_BOT_NAME,
    content,
    createdAt: FieldValue.serverTimestamp(),
    type: 'system',
  });
}

async function enqueueHits(
  roomId: string,
  hits: MusicSearchHit[],
  userId: string,
  userName: string,
  source: 'url' | 'playlist' | 'search',
): Promise<MusicCommandResult> {
  if (hits.length === 0) {
    return { ok: false, reply: 'YouTube bu arama için bir video döndürmedi. Şarkı adını veya YouTube linkini tekrar dene.', error: 'no_results' };
  }

  const snap = await stateRef(roomId).get();
  let state = asState(snap.data());
  const capacity = state.current ? MAX_QUEUE - state.queue.length : 1 + MAX_QUEUE - state.queue.length;
  const take = hits.slice(0, Math.max(0, capacity));
  if (take.length === 0) {
    return { ok: false, reply: `Kuyruk dolu (en fazla ${MAX_QUEUE} parça).`, error: 'queue_full' };
  }

  const tracks = take.map(h => toTrack(h, userId, userName));
  let reply: string;

  if (!state.current) {
    const [first, ...rest] = tracks;
    state = startTrack({ ...state, queue: [...state.queue, ...rest] }, first);
    reply = rest.length
      ? `Çalıyor: **${first.title}** — sıraya ${rest.length} parça daha eklendi.`
      : `Çalıyor: **${first.title}**${first.channel ? ` — ${first.channel}` : ''}${first.durationText ? ` · ${first.durationText}` : ''}`;
  } else {
    state = { ...state, queue: [...state.queue, ...tracks] };
    if (tracks.length === 1) {
      const t = tracks[0];
      reply = `Sıraya eklendi (#${state.queue.length}): **${t.title}**${t.durationText ? ` · ${t.durationText}` : ''}`;
    } else {
      reply = `Sıraya ${tracks.length} parça eklendi${source === 'playlist' ? ' (liste)' : ''}.`;
    }
  }

  if (hits.length > take.length) {
    reply += `\n${hits.length - take.length} parça kuyruk limitine takıldığı için atlandı.`;
  }

  await writeState(roomId, state);
  return { ok: true, reply, state };
}

export async function handleMusicCommand(input: {
  roomId: string;
  text: string;
  userId: string;
  userName: string;
  userEmail?: string | null;
}): Promise<MusicCommandResult> {
  if (!adminDb) {
    return { ok: false, reply: 'Müzik botu şu an veritabanına yazamıyor.', error: 'no_admin' };
  }

  const parsed = parseMusicCommand(input.text);
  if (!parsed) {
    return { ok: false, reply: '', error: 'not_a_command' };
  }

  try {
    const result = await runCommand(parsed, input);
    if (result.reply) await postReply(input.roomId, result.reply);
    return result;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const reply = /fetch|ENOTFOUND|Innertube|YouTube/i.test(message)
      ? 'YouTube aramasına şu an ulaşılamadı. Biraz sonra tekrar dene.'
      : `Komut işlenemedi: ${message}`;
    await postReply(input.roomId, reply).catch(() => {});
    return { ok: false, reply, error: message };
  }
}

async function runCommand(
  cmd: MusicCommand,
  input: { roomId: string; userId: string; userName: string; userEmail?: string | null },
): Promise<MusicCommandResult> {
  const { roomId, userId, userName, userEmail } = input;

  if (cmd.kind === 'help' || cmd.kind === 'unknown') {
    const extra = cmd.kind === 'unknown' ? `Bilinmeyen komut. ` : '';
    return { ok: true, reply: extra + MUSIC_HELP };
  }

  if (cmd.kind === 'search') {
    const results = await searchYouTube(cmd.query);
    const snap = await stateRef(roomId).get();
    const state = asState(snap.data());
    const next: MusicState = {
      ...state,
      lastSearch: { userId, query: cmd.query, results, at: Date.now() },
    };
    await writeState(roomId, next);
    return { ok: true, reply: formatSearchList(cmd.query, results), state: next };
  }

  if (cmd.kind === 'play') {
    const { hits, source } = await resolvePlayQuery(cmd.query);
    return enqueueHits(roomId, hits, userId, userName, source);
  }

  if (cmd.kind === 'random') {
    const snap = await stateRef(roomId).get();
    const live = asState(snap.data());
    const exclude = [live.current?.videoId, ...live.queue.map((t) => t.videoId)].filter(Boolean) as string[];
    const picked = await pickRandomTrack(cmd.mood, exclude);
    if (!picked) {
      return { ok: false, reply: 'Rastgele parça bulunamadı. Biraz sonra veya farklı bir hava ile dene.', error: 'no_results' };
    }
    const result = await enqueueHits(roomId, [picked.hit], userId, userName, 'search');
    if (!result.ok) return result;
    const tag = picked.label === 'rastgele' ? 'Rastgele' : `Rastgele · ${picked.label}`;
    return { ...result, reply: result.reply.replace(/^(Çalıyor|Sıraya eklendi)/, `${tag} — $1`) };
  }

  if (cmd.kind === 'playIndex') {
    const snap = await stateRef(roomId).get();
    const state = asState(snap.data());
    const search = state.lastSearch;
    if (!search || search.results.length === 0) {
      return { ok: false, reply: 'Önce `!search <sorgu>` ile sonuç getir.', error: 'no_search' };
    }
    const hit = search.results[cmd.index - 1];
    if (!hit) {
      return { ok: false, reply: `Listede ${cmd.index} numaralı sonuç yok (1–${search.results.length}).`, error: 'bad_index' };
    }
    return enqueueHits(roomId, [hit], userId, userName, 'search');
  }

  const snap = await stateRef(roomId).get();
  let state = asState(snap.data());

  if (cmd.kind === 'queue') return { ok: true, reply: formatQueue(state), state };
  if (cmd.kind === 'np') return { ok: true, reply: formatNowPlaying(state), state };

  if (cmd.kind === 'muteall' || cmd.kind === 'unmuteall') {
    await loadSuperCommanders();
    if (!isSuper(userEmail)) {
      return { ok: false, reply: 'Oda geneli sessizlik yalnızca süper komutana açık. Kendi müziğini panelden kısabilirsin.', error: 'forbidden' };
    }
    const nextMuted = cmd.kind === 'muteall';
    if (state.mutedForAll === nextMuted) {
      return { ok: true, reply: nextMuted ? 'Oda müziği zaten herkes için kapalı.' : 'Oda müziği zaten herkes için açık.', state };
    }
    state = {
      ...state,
      mutedForAll: nextMuted,
      mutedForAllBy: nextMuted ? userName : null,
    };
    await writeState(roomId, state);
    return {
      ok: true,
      reply: nextMuted
        ? `**${userName}** oda müziğini herkes için kapattı. Kendi sesin hâlâ sende; bu oda genelidir.`
        : `**${userName}** oda müziğini herkes için açtı.`,
      state,
    };
  }

  if (cmd.kind === 'pause') {
    if (!state.current) return { ok: false, reply: 'Çalan bir parça yok.', error: 'idle' };
    if (state.paused) return { ok: true, reply: 'Zaten duraklatıldı.', state };
    const title = state.current.title;
    state = { ...state, paused: true, pausedAtSec: elapsedSeconds(state) };
    await writeState(roomId, state);
    return { ok: true, reply: `Duraklatıldı: **${title}**`, state };
  }

  if (cmd.kind === 'resume') {
    if (!state.current) return { ok: false, reply: 'Çalan bir parça yok.', error: 'idle' };
    if (!state.paused) return { ok: true, reply: 'Zaten çalıyor.', state };
    const title = state.current.title;
    state = { ...state, paused: false, startedAt: Date.now() - state.pausedAtSec * 1000 };
    await writeState(roomId, state);
    return { ok: true, reply: `Devam: **${title}**`, state };
  }

  if (cmd.kind === 'stop') {
    if (!state.current && state.queue.length === 0) return { ok: true, reply: 'Zaten durmuş.', state };
    state = {
      ...emptyMusicState(),
      lastSearch: state.lastSearch,
      mutedForAll: state.mutedForAll,
      mutedForAllBy: state.mutedForAllBy,
      version: state.version + 1,
    };
    await writeState(roomId, state);
    return { ok: true, reply: 'Müzik durdu, kuyruk temizlendi.', state };
  }

  if (cmd.kind === 'skip') {
    if (!state.current && state.queue.length === 0) return { ok: false, reply: 'Atlanacak parça yok.', error: 'idle' };
    const skipped = state.current;
    const [next, ...rest] = state.queue;
    state = next
      ? startTrack({ ...state, queue: rest }, next)
      : {
          ...emptyMusicState(),
          lastSearch: state.lastSearch,
          mutedForAll: state.mutedForAll,
          mutedForAllBy: state.mutedForAllBy,
          version: state.version + 1,
        };
    await writeState(roomId, state);
    if (!next) return { ok: true, reply: `${skipped ? `**${skipped.title}** atlandı. ` : ''}Kuyruk bitti.`, state };
    return { ok: true, reply: `${skipped ? `**${skipped.title}** atlandı. ` : ''}Sıradaki: **${next.title}**`, state };
  }

  if (cmd.kind === 'remove') {
    const idx = cmd.index - 1;
    if (idx < 0 || idx >= state.queue.length) {
      return { ok: false, reply: `Kuyrukta ${cmd.index} numaralı parça yok.`, error: 'bad_index' };
    }
    const [removed] = state.queue.splice(idx, 1);
    state = { ...state, queue: [...state.queue] };
    await writeState(roomId, state);
    return { ok: true, reply: `Kuyruktan çıkarıldı: **${removed.title}**`, state };
  }

  return { ok: false, reply: MUSIC_HELP, error: 'unknown' };
}

/** İstemci parça bitince çağırır; yalnızca eşleşen sürümü, tek yazımla ilerletir. */
export async function advanceIfCurrent(roomId: string, videoId: string, version: number): Promise<MusicState | null> {
  if (!adminDb) return null;
  const ref = stateRef(roomId);
  const outcome = await adminDb.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const state = asState(snap.data());
    if (!state.current || state.current.videoId !== videoId || state.version !== version) {
      return { state, advanced: false };
    }
    const [next, ...rest] = state.queue;
    const following = next
      ? startTrack({ ...state, queue: rest }, next)
      : {
          ...emptyMusicState(),
          lastSearch: state.lastSearch,
          mutedForAll: state.mutedForAll,
          mutedForAllBy: state.mutedForAllBy,
          version: state.version + 1,
        };
    tx.set(ref, statePayload(following));
    return { state: following, advanced: true };
  });
  if (outcome.advanced && outcome.state.current) {
    await postReply(roomId, `Sıradaki: **${outcome.state.current.title}**`);
  }
  return outcome.state;
}
