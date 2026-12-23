// LinkUp XI oyuncu veri setini Wikidata'dan üretir.
//   node scripts/build-linkup-players.mjs [önbellek-klasörü]
// Çıktı: src/lib/games/linkup/players.ts (elle düzenlenmez; bu betikle yeniden üretilir).
// Kulüp → Wikidata eşlemesi clubs.ts içindeki CLUB_QIDS'tedir.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cacheDir = process.argv[2] || path.join(root, '.linkup-cache');
fs.mkdirSync(cacheDir, { recursive: true });
const UA = 'kule-linkup-databuild/1.0 (football quiz data build)';

const clubsSrc = fs.readFileSync(path.join(root, 'src/lib/games/linkup/clubs.ts'), 'utf8');
const qidBlock = clubsSrc.slice(clubsSrc.indexOf('CLUB_QIDS'));
/** QID → kulüp kodu */
const QID_TO_CODE = new Map();
for (const m of qidBlock.matchAll(/([A-Z]+): \[([^\]]+)\]/g)) {
  for (const q of m[2].matchAll(/'(Q\d+)'/g)) QID_TO_CODE.set(q[1], m[1]);
}
if (QID_TO_CODE.size < 80) throw new Error(`CLUB_QIDS okunamadı (${QID_TO_CODE.size})`);

async function sparql(query, key) {
  const file = path.join(cacheDir, `${key}.json`);
  if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, 'utf8'));
  for (let attempt = 0; attempt < 6; attempt++) {
    const res = await fetch('https://query.wikidata.org/sparql', {
      method: 'POST',
      headers: { 'User-Agent': UA, Accept: 'application/sparql-results+json', 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'query=' + encodeURIComponent(query),
    });
    if (res.ok) {
      const rows = (await res.json()).results.bindings;
      fs.writeFileSync(file, JSON.stringify(rows));
      return rows;
    }
    console.error(`  sparql ${key}: ${res.status}, yeniden deneniyor`);
    await new Promise((r) => setTimeout(r, 6000 * (attempt + 1)));
  }
  throw new Error(`SPARQL başarısız: ${key}`);
}
/** Etiketlerde bazen Latin harfine benzeyen Yunanca/Kiril harfler olur; bunlar aramayı bozar. */
const latin = (s) => !/[\u0370-\u03FF\u0400-\u04FF]/.test(s);
const id = (uri) => uri.slice(uri.lastIndexOf('/') + 1);
const year = (v) => (v ? Number(v.slice(0, v.indexOf('-', 1))) : null);

// 1) Kulüp kayıtları (kiralık dönemler dahil), başlangıç yıllarıyla.
const stints = new Map(); // pid → Map(code → ilk yıl)
const qids = [...QID_TO_CODE.keys()];
for (let i = 0; i < qids.length; i += 6) {
  const part = qids.slice(i, i + 6);
  const rows = await sparql(`SELECT ?p ?c ?s WHERE {
    VALUES ?c { ${part.map((q) => 'wd:' + q).join(' ')} }
    ?p p:P54 ?st . ?st ps:P54 ?c . ?p wdt:P106 wd:Q937857 .
    OPTIONAL { ?st pq:P580 ?s }
  }`, `stints-${part.join('-')}`);
  for (const r of rows) {
    const pid = id(r.p.value);
    const code = QID_TO_CODE.get(id(r.c.value));
    const y = year(r.s?.value);
    let m = stints.get(pid);
    if (!m) stints.set(pid, (m = new Map()));
    const prev = m.get(code);
    if (prev === undefined || (y !== null && (prev === null || y < prev))) m.set(code, y);
  }
  console.log(`kulüpler ${Math.min(i + 6, qids.length)}/${qids.length} · ${stints.size} oyuncu`);
}

// 2) Oyuncu bilgileri: ad, milliyet, doğum yılı, tanınırlık (Wikipedia dil sayısı).
const pids = [...stints.keys()];
const info = new Map();
for (let i = 0; i < pids.length; i += 1500) {
  const part = pids.slice(i, i + 1500);
  const rows = await sparql(`SELECT ?p ?en ?tr ?any ?born ?links ?sport ?cit WHERE {
    VALUES ?p { ${part.map((q) => 'wd:' + q).join(' ')} }
    OPTIONAL { ?p rdfs:label ?en FILTER(LANG(?en) = "en") }
    OPTIONAL { ?p rdfs:label ?tr FILTER(LANG(?tr) = "tr") }
    OPTIONAL { ?p rdfs:label ?any FILTER(LANG(?any) = "mul") }
    OPTIONAL { ?p wdt:P569 ?born }
    OPTIONAL { ?p wikibase:sitelinks ?links }
    OPTIONAL { ?p wdt:P1532 ?sp . ?sp rdfs:label ?sport FILTER(LANG(?sport) = "tr") }
    OPTIONAL { ?p wdt:P27 ?ct . ?ct rdfs:label ?cit FILTER(LANG(?cit) = "tr") }
  }`, `info-${i}`);
  for (const r of rows) {
    const pid = id(r.p.value);
    const cur = info.get(pid) ?? { names: new Set(), sport: new Set(), cit: new Set() };
    for (const n of [r.en?.value, r.any?.value, r.tr?.value]) if (n && latin(n)) { cur.names.add(n); break; }
    if (r.tr?.value) cur.trName = r.tr.value;
    if (r.born?.value) cur.born = year(r.born.value);
    if (r.links?.value) cur.links = Number(r.links.value);
    if (r.sport?.value) cur.sport.add(r.sport.value);
    if (r.cit?.value) cur.cit.add(r.cit.value);
    info.set(pid, cur);
  }
  console.log(`bilgi ${Math.min(i + 1500, pids.length)}/${pids.length}`);
}

// Milliyet adları: oyunda kısa ve tanıdık biçim.
const COUNTRY_FIX = {
  'Birleşik Krallık': 'İngiltere', 'Büyük Britanya ve Kuzey İrlanda Birleşik Krallığı': 'İngiltere',
  'Büyük Britanya ve İrlanda Birleşik Krallığı': 'İngiltere', 'Britanya İmparatorluğu': 'İngiltere',
  'Amerika Birleşik Devletleri': 'ABD', 'Türkiye Cumhuriyeti': 'Türkiye', 'Osmanlı İmparatorluğu': 'Türkiye',
  'Hollanda Krallığı': 'Hollanda', 'Krallık Hollanda': 'Hollanda', 'İtalya Krallığı': 'İtalya',
  'Batı Almanya': 'Almanya', 'Doğu Almanya': 'Almanya', 'Alman İmparatorluğu': 'Almanya', 'Rus İmparatorluğu': 'Rusya',
  'Sovyet Sosyalist Cumhuriyetler Birliği': 'SSCB', 'Sovyetler Birliği': 'SSCB',
  'Yugoslavya Sosyalist Federal Cumhuriyeti': 'Yugoslavya', 'Yugoslavya Krallığı': 'Yugoslavya', 'Yugoslavya Federal Cumhuriyeti': 'Yugoslavya',
  'Çekoslovakya Sosyalist Cumhuriyeti': 'Çekoslovakya', 'Çek Cumhuriyeti': 'Çekya', 'Slovakya Cumhuriyeti': 'Slovakya',
  'Kongo Demokratik Cumhuriyeti': 'DR Kongo', 'Çin Halk Cumhuriyeti': 'Çin', 'Birleşik Arap Emirlikleri': 'BAE',
};
const HOME = ['İngiltere', 'İskoçya', 'Galler', 'Kuzey İrlanda'];
/** Oyuncunun forma giydiği milli takım(lar)ı; yoksa vatandaşlığı. İlki gösterilir, hepsi doğru sayılır. */
function countriesOf(x) {
  const list = [...new Set([...(x.sport.size ? x.sport : x.cit)].map((c) => COUNTRY_FIX[c] ?? c))];
  // Birleşik Krallık oyuncusunun ev ülkesi (İngiltere/İskoçya...) varsa genel adı at.
  const home = list.filter((c) => HOME.includes(c) && c !== 'İngiltere');
  const out = home.length ? list.filter((c) => c !== 'İngiltere' || x.sport.has('İngiltere')) : list;
  return out.sort((a, b) => (HOME.includes(b) ? 1 : 0) - (HOME.includes(a) ? 1 : 0) || a.localeCompare(b, 'tr')).slice(0, 3);
}

const clean = (s) => s.replace(/\s*\(.*?\)\s*/g, ' ').replace(/[|\n\r]/g, ' ').replace(/\s+/g, ' ').trim();
const out = [];
for (const [pid, m] of stints) {
  const x = info.get(pid);
  if (!x || !x.names.size) continue;
  const links = x.links ?? 0;
  const clubs = [...m.entries()];
  // Tek kulüplü oyuncular yalnızca biraz tanınıyorsa (ülke modu ve arama için) alınır.
  if (clubs.length < 2 && links < 4) continue;
  if (clubs.length >= 2 && links < 2) continue;
  const countries = countriesOf(x);
  if (!countries.length) continue;
  const name = clean([...x.names][0]);
  if (!name || /^Q\d+$/.test(name)) continue;
  // Kariyer sırası: başlangıç yılına göre; yılı bilinmeyenler sona.
  clubs.sort((a, b) => (a[1] ?? 9999) - (b[1] ?? 9999));
  const dated = clubs.every(([, y]) => y !== null) ? 1 : 0;
  const alias = x.trName && latin(x.trName) && clean(x.trName) !== name ? clean(x.trName) : '';
  out.push({ pid, name, alias, country: countries.join(','), born: x.born ?? 0, links, dated, clubs: clubs.map(([c]) => c) });
}
// Elle eklenen oyuncular / düzeltmeler (players-extra.ts).
const normName = (t) => t.replace(/İ/g, 'i').replace(/I/g, 'i').toLowerCase().replace(/ı/g, 'i').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const extraSrc = fs.readFileSync(path.join(root, 'src/lib/games/linkup/players-extra.ts'), 'utf8');
const extraLines = extraSrc.slice(extraSrc.indexOf('`') + 1, extraSrc.lastIndexOf('`')).split('\n').map((l) => l.trim()).filter(Boolean);
const byName = new Map();
for (const p of out) for (const n of [p.name, p.alias].filter(Boolean)) {
  const k = normName(n); if (!byName.has(k)) byName.set(k, []); byName.get(k).push(p);
}
let merged = 0, added = 0;
for (const line of extraLines) {
  const [name, country, clubsRaw] = line.split('|');
  const clubs = clubsRaw.trim().split(/\s+/).filter((c) => [...QID_TO_CODE.values()].includes(c));
  if (!clubs.length) continue;
  const cands = byName.get(normName(name)) ?? [];
  const hit = cands.find((p) => p.clubs.some((c) => clubs.includes(c))) ?? (cands.length === 1 && cands[0].links < 8 ? cands[0] : null);
  if (hit) {
    const extra = clubs.filter((c) => !hit.clubs.includes(c));
    if (extra.length) {
      // Elle verilen sıra kariyer sırasıdır: eksik kulüpleri o sıraya göre yerleştir.
      hit.clubs = [...new Set([...clubs, ...hit.clubs])].sort((a, b) => {
        const ia = clubs.indexOf(a), ib = clubs.indexOf(b);
        return ia >= 0 && ib >= 0 ? ia - ib : 0;
      });
      hit.dated = 0; merged++;
    }
    if (!hit.country.split(',').includes(country)) hit.country = [...hit.country.split(','), country].slice(0, 3).join(',');
  } else {
    // Elle eklenenler oyun için seçilmiş tanınan adlardır.
    out.push({ pid: 'h' + normName(name).replace(/ /g, '-'), name, alias: '', country, born: 0, links: 20, dated: 0, clubs });
    added++;
  }
}
console.log(`ek liste: ${merged} oyuncuya kulüp eklendi, ${added} yeni oyuncu`);
out.sort((a, b) => b.links - a.links || a.name.localeCompare(b.name));
console.log(`toplam ${out.length} oyuncu`);

const lines = out.map((p) => [p.pid.startsWith('Q') ? p.pid.slice(1) : p.pid, p.name, p.alias, p.country, p.born || '', p.links, p.dated, p.clubs.join(' ')].join('|'));
const ts = `
// BU DOSYA ÜRETİLMİŞTİR — elle düzenleme. Yeniden üretmek için: node scripts/build-linkup-players.mjs
// Kaynak: Wikidata (CC0). Satır: qid|ad|türkçe ad|ülke(ler, virgülle)|doğum yılı|tanınırlık|kariyer tarihli mi|kulüpler (kariyer sırasıyla)
export const PLAYER_LINES = ${JSON.stringify(lines.join('\n'))};
`;
fs.writeFileSync(path.join(root, 'src/lib/games/linkup/players.ts'), ts);
console.log('yazıldı: src/lib/games/linkup/players.ts', (ts.length / 1024).toFixed(0) + ' KB');
