import type { Gathering, GatheringPerson, RoomPlay, RoomVisit } from './types';

const TZ = 'Europe/Istanbul';
const SPLIT_GAP = 75 * 60 * 1000;
const LATE_AFTER = 12 * 60 * 1000;
const EARLY_BEFORE = 12 * 60 * 1000;
const STALE_MS = 3 * 60 * 1000;

function dayKey(ms: number) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date(ms));
}

function clock(ms: number) {
  return new Intl.DateTimeFormat('tr-TR', {
    timeZone: TZ, hour: '2-digit', minute: '2-digit',
  }).format(new Date(ms));
}

function dayLabel(key: string, now: number) {
  const today = dayKey(now);
  const yesterday = dayKey(now - 24 * 60 * 60 * 1000);
  if (key === today) return 'Bugün';
  if (key === yesterday) return 'Dün';
  const [y, m, d] = key.split('-').map(Number);
  return new Intl.DateTimeFormat('tr-TR', {
    timeZone: TZ, day: 'numeric', month: 'long',
  }).format(new Date(Date.UTC(y, (m || 1) - 1, d || 1, 12)));
}

export function durationLabel(minutes: number) {
  const m = Math.max(1, Math.round(minutes));
  if (m < 60) return `${m} dk`;
  const h = Math.floor(m / 60);
  const rest = m % 60;
  return rest ? `${h} sa ${rest} dk` : `${h} sa`;
}

function names(list: { name: string }[]) {
  const clean = list.map((p) => p.name).filter(Boolean);
  if (clean.length <= 1) return clean[0] || 'Birisi';
  if (clean.length === 2) return `${clean[0]} ve ${clean[1]}`;
  return `${clean.slice(0, -1).join(', ')} ve ${clean[clean.length - 1]}`;
}

interface Span {
  visit: RoomVisit;
  start: number;
  end: number;
  open: boolean;
}

function spansOf(visits: RoomVisit[], now: number): Span[] {
  return visits.map((visit) => {
    const fresh = now - visit.lastSeenAt < STALE_MS;
    const open = visit.leftAt == null && fresh;
    const end = visit.leftAt ?? (fresh ? now : visit.lastSeenAt);
    return { visit, start: visit.joinedAt, end: Math.max(visit.joinedAt, end), open };
  }).filter((s) => s.end > s.start || s.open);
}

function cluster(spans: Span[]): Span[][] {
  const sorted = [...spans].sort((a, b) => a.start - b.start);
  const groups: Span[][] = [];
  for (const span of sorted) {
    const last = groups[groups.length - 1];
    if (!last) {
      groups.push([span]);
      continue;
    }
    const coveredUntil = Math.max(...last.map((s) => s.end));
    if (span.start - coveredUntil <= SPLIT_GAP) last.push(span);
    else groups.push([span]);
  }
  return groups;
}

function peopleOf(spans: Span[], t0: number, now: number): GatheringPerson[] {
  const byUser = new Map<string, Span[]>();
  for (const span of spans) {
    const list = byUser.get(span.visit.userId) || [];
    list.push(span);
    byUser.set(span.visit.userId, list);
  }
  const people: GatheringPerson[] = [];
  for (const [userId, list] of byUser) {
    const arrivedAt = Math.min(...list.map((s) => s.start));
    const leftAt = Math.max(...list.map((s) => s.end));
    const stillHere = list.some((s) => s.open);
    let minutes = 0;
    const merged = [...list].sort((a, b) => a.start - b.start);
    let cursor = 0;
    for (const s of merged) {
      const from = Math.max(s.start, cursor);
      if (s.end > from) minutes += (s.end - from) / 60000;
      cursor = Math.max(cursor, s.end);
    }
    people.push({
      userId,
      name: list[0].visit.name || 'Oyuncu',
      photoURL: list.find((s) => s.visit.photoURL)?.visit.photoURL || '',
      arrivedAt,
      leftAt,
      minutes: Math.max(1, minutes),
      late: arrivedAt > t0 + LATE_AFTER,
      early: arrivedAt < t0 - EARLY_BEFORE,
      stillHere,
    });
  }
  return people.sort((a, b) => a.arrivedAt - b.arrivedAt);
}

function togetherAt(spans: Span[]): number {
  const starts = [...spans].sort((a, b) => a.start - b.start);
  for (const span of starts) {
    const n = spans.filter((s) => s.start <= span.start && s.end >= span.start).length;
    if (n >= 2) return span.start;
  }
  return starts[0]?.start ?? Date.now();
}

function linesFor(people: GatheringPerson[], games: { name: string; startedAt: number }[], start: number, end: number, ongoing: boolean) {
  const core = people.filter((p) => !p.late && !p.early);
  const late = people.filter((p) => p.late);
  const early = people.filter((p) => p.early);
  const lines: string[] = [];

  if (people.length < 2) {
    const one = people[0];
    if (!one) return ['Bu aralıkta kimse durmamış.'];
    lines.push(ongoing
      ? `${one.name} ${clock(one.arrivedAt)}'te uğradı, hâlâ burada.`
      : `${one.name} ${clock(one.arrivedAt)}'te uğradı ve ${durationLabel(one.minutes)} kaldı.`);
    lines.push('Ekip toplanmadı.');
    return lines;
  }

  if (early.length) {
    lines.push(`${names(early)} ekipten önce odadaydı.`);
  }
  lines.push(`${clock(start)}'te ${names(core.length ? core : people)} toplandı.`);
  for (const person of late) {
    lines.push(`${person.name} ${clock(person.arrivedAt)}'te sonradan katıldı.`);
  }
  if (games.length) {
    const unique = [...new Set(games.map((g) => g.name))];
    const first = games.reduce((a, b) => a.startedAt < b.startedAt ? a : b);
    lines.push(unique.length === 1
      ? `${clock(first.startedAt)}'te ${unique[0]} oynadılar.`
      : `${unique.join(' ve ')} oynadılar.`);
  } else {
    lines.push('Masa açılmamış, sesli takılmışlar.');
  }
  lines.push(ongoing ? 'Hâlâ birlikte duruyorlar.' : `${clock(end)}'te dağıldılar.`);
  return lines;
}

export function gatherHistory(visits: RoomVisit[], plays: RoomPlay[], now = Date.now()): Gathering[] {
  const live = spansOf(visits, now);
  const cards: Gathering[] = [];

  for (const group of cluster(live)) {
    const start = Math.min(...group.map((s) => s.start));
    const end = Math.max(...group.map((s) => s.end));
    const t0 = togetherAt(group);
    const people = peopleOf(group, t0, now);
    const ongoing = people.some((p) => p.stillHere);
    const games = plays
      .filter((play) => {
        const playEnd = play.endedAt ?? (now - play.updatedAt > 2 * 60 * 60 * 1000 ? play.updatedAt : now);
        return play.startedAt <= end && playEnd >= start;
      })
      .map((play) => ({ name: play.game, startedAt: play.startedAt }))
      .sort((a, b) => a.startedAt - b.startedAt);

    cards.push({
      id: `${dayKey(t0)}-${start}`,
      dayKey: dayKey(t0),
      dayLabel: dayLabel(dayKey(t0), now),
      start: t0,
      end,
      ongoing,
      crew: people.length >= 2,
      people,
      games,
      lines: linesFor(people, games, t0, end, ongoing),
    });
  }

  return cards.sort((a, b) => b.start - a.start);
}
