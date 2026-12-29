import * as THREE from 'three';
import type { PokerState } from '@/lib/games/poker/types';
import { tableLayout, type TableLayout } from '@/components/games/cards/layout';
import {
  addLights, buildLogo, buildTable, cardGeometry, cardKit, CH, croupierSpot, CW, fitCamera, makeRenderer, outline, RAIL_OUT, screenPoint,
} from '@/components/games/cards/tableKit';
import { chipTexture, chipTopTexture, dealerTexture } from '@/components/games/cards/textures';

/**
 * Poker masasının three.js sahnesi. React'ten bağımsızdır: `update()` ile durumu alır, kartları ve fişleri
 * hedeflerine uçurur. Bahisler yığından masaya, tur sonunda ortadaki pota, el sonunda kazananın önüne kayar.
 *
 * Dünya: masa merkezi orijinde, çuha y = 0. Ekrandaki oyuncu (rel 0) +z tarafında. Koltuklar elips üzerinde
 * saat yönünde dizilir: rel 1 sol altta, karşı koltuk üstte. Her koltuğun yerel ekseninde +z oyuncuya doğrudur.
 */

/** Çuhanın yarı uzunlukları: yatay düzen ve dikey (90° dönmüş, daha tombul) düzen. */
const LAND: [number, number] = [6.9, 3.75];
const PORT: [number, number] = [5.2, 4.1];
/**
 * Koltuk açıları (derece; 0 = ben, saat yönünde). Kurpiyerin köşesi (yatayda üst sol, dikeyde üst sağ) boş kalır;
 * dikeyde yandakiler ortadaki kartlara değmesin diye yukarı ya da aşağı kayar.
 */
const SEATS_LAND: Record<number, number[]> = { 2: [0, 180], 3: [0, 94, 246], 4: [0, 90, 180, 270], 5: [0, 72, 168, 222, 288], 6: [0, 50, 97, 180, 240, 300] };
const SEATS_PORT: Record<number, number[]> = { 2: [0, 180], 3: [0, 114, 246], 4: [0, 112, 180, 248], 5: [0, 66, 132, 188, 294], 6: [0, 60, 120, 180, 246, 300] };
const CHIP_R = 0.2;
const CHIP_H = 0.058;
const DENOMS: [number, string, string][] = [
  [5000, '#e0567a', '5K'], [1000, '#d9a521', '1K'], [500, '#6b2fa3', '500'], [100, '#141414', '100'],
  [25, '#1f8a4c', '25'], [5, '#b3121f', '5'], [1, '#dfe2e8', '1'],
];

export interface SceneInput {
  state: PokerState;
  /** Ekranın altındaki koltuk. */
  my: number;
  /** Oturuyor ve kartları biliniyor. */
  seated: boolean;
}

export interface Anchor { x: number; y: number }
export interface Anchors { plates: Anchor[]; bets: Anchor[]; pot: Anchor; board: Anchor; croupier: Anchor }

interface Pose { p: THREE.Vector3; q: THREE.Quaternion; s: number }
interface Anim { dur: number; delay?: number; arc?: number; from?: Pose }
interface Hold { value: number; until: number }
interface Flight { g: THREE.Group; from: THREE.Vector3; to: THREE.Vector3; t0: number; dur: number; arc: number }

class Body {
  from: Pose;
  to: Pose;
  t0 = 0;
  dur = 0;
  arc = 0;
  shown = false;
  hideAt = 0;
  constructor(public obj: THREE.Object3D) {
    this.from = { p: new THREE.Vector3(), q: new THREE.Quaternion(), s: 1 };
    this.to = { p: new THREE.Vector3(), q: new THREE.Quaternion(), s: 1 };
    obj.visible = false;
  }
}

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const hash = (n: number) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

/** Miktarı fişlere böler. Yığınlar renkli görünsün diye her renkten birkaç fiş bir alt renge bırakılır. */
function decompose(amount: number, colorful: boolean) {
  const out: [number, number][] = [];
  let rest = Math.max(0, Math.floor(amount));
  DENOMS.forEach(([d], i) => {
    let n = Math.floor(rest / d);
    if (colorful && n >= 2 && i < DENOMS.length - 1) n -= 1;
    if (n > 0) { out.push([i, n]); rest -= n * d; }
  });
  return out;
}

export class PokerScene {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(40, 1, 0.5, 80);
  private faces: Body[] = [];
  private fronts: THREE.Mesh[] = [];
  private blinds: Body[] = [];
  private rings: THREE.Mesh[] = [];
  private dealerBtn: Body;
  private chipMats: THREE.Material[][] = [];
  private chipGeo = new THREE.CylinderGeometry(CHIP_R, CHIP_R, CHIP_H, 28);
  private stackPiles: THREE.Group[] = [];
  private betPiles: THREE.Group[] = [];
  private potPile = new THREE.Group();
  private stackAmt: number[] = [];
  private betAmt: number[] = [];
  private potAmt = -1;
  private stackHold: Hold[][] = [];
  private betHold: Hold[][] = [];
  private potHold: Hold[] = [];
  private flights: Flight[] = [];
  private input: SceneInput | null = null;
  private prev: PokerState | null = null;
  private winCards = new Set<number>();
  private raf = 0;
  private running = false;
  private disposed = false;
  private disposables: { dispose: () => void }[] = [];
  private width = 1;
  private height = 1;
  /** Dikey ekranda masa 90° döner; uzun kenar ekranın boyuna gelir. */
  private portrait = false;
  private table: ReturnType<typeof buildTable> | null = null;
  private ui: TableLayout = tableLayout('poker', 1, 1);
  private off = { ox: 0, oy: 0 };

  private logo: THREE.Mesh;

  constructor(private host: HTMLElement, private cb: { onLayout?: (a: Anchors) => void }) {
    this.renderer = makeRenderer(host, 'pk-canvas');
    addLights(this.scene);
    this.logo = buildLogo(this.renderer, 'KULE POKER', 4.6, this.disposables);
    this.scene.add(this.logo);
    this.buildCards();
    this.dealerBtn = this.buildDealer();
    this.buildChips();
    this.resize();
    this.start();
  }

  /* ───────── kurulum ───────── */

  /** Masa düzene göre kurulur; yatay ↔ dikey geçişte yeniden çizilir. */
  private setTable(portrait: boolean) {
    if (this.table && this.portrait === portrait) return;
    this.portrait = portrait;
    if (this.table) { this.scene.remove(this.table.group); this.table.dispose(); }
    const [a, b] = portrait ? PORT : LAND;
    this.table = buildTable(this.renderer, a, b, ['#2b3f9e', '#131a55'], 1.55, '#1a1026', '#c79bff');
    this.table.group.rotation.y = portrait ? Math.PI / 2 : 0;
    this.scene.add(this.table.group);
    this.logo.position.z = portrait ? 2.6 : 1.75;
  }

  private buildCards() {
    const { faces, backMat, make } = cardKit(this.renderer, this.disposables);
    // Kazanan kartların çevresindeki ince altın çerçeve.
    const ringGeo = cardGeometry(0.09);
    const ringMat = new THREE.MeshBasicMaterial({ color: '#f0b93a' });
    this.disposables.push(ringGeo, ringMat);
    for (let i = 0; i < 52; i++) {
      const mat = new THREE.MeshBasicMaterial({ map: faces[i] });
      this.disposables.push(mat);
      const { g, f } = make(mat);
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.visible = false;
      g.add(ring);
      this.scene.add(g);
      this.rings.push(ring);
      this.fronts.push(f);
      this.faces.push(new Body(g));
    }
    for (let i = 0; i < 12; i++) { const { g } = make(backMat); this.scene.add(g); this.blinds.push(new Body(g)); }
  }

  private buildDealer() {
    const tex = dealerTexture(this.renderer);
    const geo = new THREE.CylinderGeometry(0.27, 0.27, 0.07, 40);
    const side = new THREE.MeshLambertMaterial({ color: '#d9dce2' });
    const top = new THREE.MeshLambertMaterial({ map: tex });
    const m = new THREE.Mesh(geo, [side, top, side]);
    m.castShadow = true;
    m.rotation.y = Math.PI / 2;
    const g = new THREE.Group(); g.add(m);
    this.scene.add(g);
    this.disposables.push(tex, geo, side, top);
    return new Body(g);
  }

  private buildChips() {
    for (const [, color, label] of DENOMS) {
      const sideT = chipTexture(this.renderer, color);
      const topT = chipTopTexture(this.renderer, color, label, label === '1' ? '#3a4150' : undefined);
      const side = new THREE.MeshLambertMaterial({ map: sideT });
      const top = new THREE.MeshLambertMaterial({ map: topT });
      this.chipMats.push([side, top, side]);
      this.disposables.push(sideT, topT, side, top);
    }
    this.disposables.push(this.chipGeo);
    for (let i = 0; i < 6; i++) {
      const a = new THREE.Group(); const b = new THREE.Group();
      this.scene.add(a, b);
      this.stackPiles.push(a); this.betPiles.push(b);
      this.stackAmt.push(-1); this.betAmt.push(-1);
      this.stackHold.push([]); this.betHold.push([]);
    }
    this.scene.add(this.potPile);
  }

  /** Fiş yığını: her renk ayrı sütun. */
  private fillPile(g: THREE.Group, amount: number, kind: 'stack' | 'bet' | 'pot', seed = 0) {
    while (g.children.length) g.remove(g.children[0]);
    if (amount <= 0) return;
    const parts = decompose(amount, kind === 'stack');
    const maxH = kind === 'stack' ? 15 : kind === 'pot' ? 16 : 10;
    const cols: { d: number; n: number }[] = [];
    for (const [d, n] of parts) {
      let left = Math.min(n, maxH * 3);
      while (left > 0) { const k = Math.min(maxH, left); cols.push({ d, n: k }); left -= k; }
    }
    const step = CHIP_R * 2.15;
    cols.forEach((col, ci) => {
      let cx: number, cz: number;
      if (kind === 'pot') { const per = 6; const row = Math.floor(ci / per); const inRow = Math.min(per, cols.length - row * per); cx = (ci % per - (inRow - 1) / 2) * step; cz = row * step * 0.95; }
      else if (kind === 'stack') { const per = 3; cx = (ci % per) * step - step; cz = Math.floor(ci / per) * step * 0.95; }
      else { const ang = ci * 2.1; const rr = ci === 0 ? 0 : step * (0.62 + 0.08 * ci); cx = Math.cos(ang) * rr; cz = Math.sin(ang) * rr; }
      for (let h = 0; h < col.n; h++) {
        const c = new THREE.Mesh(this.chipGeo, this.chipMats[col.d]);
        c.position.set(cx + (hash(ci * 31 + h + seed) - 0.5) * 0.025, CHIP_H / 2 + 0.004 + h * CHIP_H, cz + (hash(ci * 17 + h * 3 + seed) - 0.5) * 0.025);
        c.rotation.y = hash(h * 7 + ci + seed) * 6.28;
        c.castShadow = true; c.receiveShadow = true;
        g.add(c);
      }
    });
  }

  /* ───────── yerleşim ───────── */

  private axes(): [number, number] { return this.portrait ? [PORT[1], PORT[0]] : LAND; }

  /** Koltuğun masa kenarındaki noktası ve yüzü (yaw). */
  private seatFrame(r: number, n: number) {
    const deg = (this.portrait ? SEATS_PORT : SEATS_LAND)[n]?.[r];
    const phi = deg === undefined ? (2 * Math.PI * r) / n : (deg * Math.PI) / 180;
    const [a, b] = this.axes();
    const x = -a * Math.sin(phi), z = b * Math.cos(phi);
    const nx = x / (a * a), nz = z / (b * b);
    const len = Math.hypot(nx, nz) || 1;
    return { x, z, yaw: Math.atan2(nx / len, nz / len) };
  }
  private seatPoint(r: number, n: number, lx: number, ly: number, lz: number) {
    const f = this.seatFrame(r, n);
    const c = Math.cos(f.yaw), s = Math.sin(f.yaw);
    return new THREE.Vector3(f.x + lx * c + lz * s, ly, f.z - lx * s + lz * c);
  }
  private quat(x: number, y: number, z: number) { return new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z, 'YXZ')); }
  private faceUp(yaw: number) { return this.quat(-Math.PI / 2, yaw, 0); }
  private faceDown(yaw: number) { return this.quat(Math.PI / 2, yaw, 0); }

  /** Çekilen kartların toplandığı nokta ile pot. */
  private spot(name: 'deck' | 'pot') {
    if (name === 'deck') return new THREE.Vector3(0, 0, -1.6);
    return this.portrait ? new THREE.Vector3(0.45, 0, 1.45) : new THREE.Vector3(0.45, 0, -1.2);
  }
  private deckPose(k = 0): Pose {
    // Desteyi kurpiyer tutar: kartlar onun önünden uçar.
    const [a, b] = this.portrait ? PORT : LAND;
    const p = croupierSpot(a, b, this.portrait, -0.75);
    p.y = 0.3 + k * 0.004;
    return { p, q: this.faceDown(0), s: 0.8 };
  }
  private boardPose(i: number): Pose {
    const s = 1.34;
    return { p: new THREE.Vector3((i - 2) * (CW + 0.07) * s, 0.012, this.portrait ? -0.15 : 0.35), q: this.faceUp(0), s };
  }
  private muckPose(seat: number, k: number): Pose {
    const p = this.spot('deck').add(new THREE.Vector3((hash(seat * 5 + k) - 0.5) * 0.5, 0.012 + hash(seat + k * 9) * 0.03, (hash(seat * 3 + k) - 0.5) * 0.4));
    return { p, q: this.faceDown(hash(seat * 11 + k) * 6.28), s: 0.8 };
  }
  private holePose(r: number, n: number, k: number, open: boolean): Pose {
    const f = this.seatFrame(r, n);
    if (open) {
      // Açılan kartlar bize dönük, biraz büyük ve merkeze yakın.
      const p = this.seatPoint(r, n, (k - 0.5) * 0.74, 0.02 + k * 0.006, -1.2);
      return { p, q: this.faceUp(0), s: 1.12 };
    }
    const p = this.seatPoint(r, n, (k - 0.5) * 0.42, 0.012 + k * 0.006, -1.0);
    return { p, q: this.faceDown(f.yaw + (k - 0.5) * 0.1), s: 0.82 };
  }
  private stackPos(r: number, n: number) { return this.portrait ? this.seatPoint(r, n, 1.05, 0, -0.5) : this.seatPoint(r, n, 1.25, 0, -0.85); }
  private betPos(r: number, n: number) { 
    // Tam karşıdaki oyuncunun bahsi pota karışmasın diye yana açılır.
    const across = r * 2 === n;
    return this.seatPoint(r, n, across ? 1.1 : 0, 0, across ? -1.75 : -1.95);
  }

  /** Kendi kartlarım: kameraya bağlı, ekranın altında. */
  private myPoses(open: boolean): Pose[] {
    const cam = this.camera;
    cam.updateMatrixWorld();
    const { hand } = this.ui;
    const dist = 5;
    const cy = this.height - hand.bottom - hand.h / 2;
    const { x, y, unit } = screenPoint(cam, this.off, this.width, this.height, hand.cx, cy, dist);
    const scale = (hand.h * 0.96 * unit) / CH;
    return [0, 1].map((k) => {
      const d = k - 0.5;
      // Öndeki kart kameraya biraz yakın; ekrandaki yeri kaymasın diye konumu da orantılanır.
      const near = 1 - (k * 0.02) / dist;
      const p = new THREE.Vector3((x + d * CW * scale * 0.8) * near, y * near, -dist * near).applyMatrix4(cam.matrixWorld);
      const lq = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, open ? 0 : Math.PI, -d * 0.1));
      return { p, q: cam.quaternion.clone().multiply(lq), s: scale };
    });
  }

  /* ───────── hedefler ve animasyon ───────── */

  private retarget(b: Body, to: Pose, a: Anim, now: number) {
    b.hideAt = 0;
    if (!b.shown) {
      const from = a.from ?? to;
      b.from = { p: from.p.clone(), q: from.q.clone(), s: from.s };
      b.to = { p: to.p.clone(), q: to.q.clone(), s: to.s };
      b.t0 = now + (a.delay ?? 0); b.dur = a.from ? a.dur : 0; b.arc = a.arc ?? 0;
      b.shown = true;
      // Gecikmeli uçuşta kart, kalkış anına kadar görünmez.
      b.obj.visible = !(a.from && (a.delay ?? 0) > 0);
      this.apply(b, now);
      return;
    }
    const same = b.to.p.distanceToSquared(to.p) < 1e-7 && b.to.q.angleTo(to.q) < 1e-4 && Math.abs(b.to.s - to.s) < 1e-4;
    if (same && !a.from) return;
    const cur = a.from ?? { p: b.obj.position.clone(), q: b.obj.quaternion.clone(), s: b.obj.scale.x };
    b.from = { p: cur.p.clone(), q: cur.q.clone(), s: cur.s };
    b.to = { p: to.p.clone(), q: to.q.clone(), s: to.s };
    b.t0 = now + (a.delay ?? 0); b.dur = a.dur; b.arc = a.arc ?? 0;
  }
  private hide(b: Body) { b.shown = false; b.obj.visible = false; b.hideAt = 0; }
  private apply(b: Body, now: number) {
    if (now >= b.t0 && b.shown) b.obj.visible = true;
    const k = b.dur <= 0 ? 1 : Math.min(1, Math.max(0, (now - b.t0) / b.dur));
    const e = ease(k);
    b.obj.position.lerpVectors(b.from.p, b.to.p, e);
    if (b.arc) b.obj.position.y += Math.sin(Math.PI * e) * b.arc;
    b.obj.quaternion.slerpQuaternions(b.from.q, b.to.q, e);
    b.obj.scale.setScalar(b.from.s + (b.to.s - b.from.s) * e);
  }
  private poseOf(b: Body): Pose { return { p: b.obj.position.clone(), q: b.obj.quaternion.clone(), s: b.obj.scale.x }; }

  private fly(amount: number, from: THREE.Vector3, to: THREE.Vector3, delay: number, dur: number) {
    if (amount <= 0) return;
    const g = new THREE.Group();
    this.fillPile(g, amount, 'bet', Math.floor(hash(amount) * 100));
    g.position.copy(from); g.visible = false;
    this.scene.add(g);
    const now = performance.now();
    this.flights.push({ g, from: from.clone(), to: to.clone(), t0: now + delay, dur, arc: 0.55 });
  }

  update(input: SceneInput) {
    const p = this.input?.state ?? null;
    this.input = input;
    this.diff(p, input.state);
    this.layout();
  }

  /** Durum farkından fiş uçuşları ve tutmalar üretir. */
  private diff(p: PokerState | null, s: PokerState) {
    if (!p || p === s) return;
    const now = performance.now();
    const n = s.seats.length;
    const rel = (seat: number) => (seat - this.input!.my + n) % n;
    if (p.seats.length !== n) return;
    const newDeal = s.dealId !== p.dealId;
    if (newDeal) {
      this.potHold = []; this.betHold = this.betHold.map(() => []); this.stackHold = this.stackHold.map(() => []);
      for (let i = 0; i < n; i++) {
        if (s.bets[i] > 0) {
          this.fly(s.bets[i], this.stackPos(rel(i), n), this.betPos(rel(i), n), 250, 420);
          this.betHold[i] = [{ value: 0, until: now + 670 }];
        }
      }
      return;
    }
    const collected = p.bets.some((b) => b > 0) && (s.street !== p.street || s.phase !== 'betting' && p.phase === 'betting' || s.bets.every((b) => b === 0));
    if (collected) {
      for (let i = 0; i < n; i++) {
        const refund = Math.max(0, p.committed[i] - s.committed[i]);
        const toPot = p.bets[i] - refund;
        if (toPot > 0) this.fly(toPot, this.betPos(rel(i), n), this.spot('pot'), 120 + i * 40, 480);
        if (refund > 0) this.fly(refund, this.betPos(rel(i), n), this.stackPos(rel(i), n), 60, 420);
      }
      this.potHold = [{ value: p.pot, until: now + 600 + n * 40 }];
    } else {
      for (let i = 0; i < n; i++) {
        const add = s.bets[i] - p.bets[i];
        if (add > 0) {
          this.fly(add, this.stackPos(rel(i), n), this.betPos(rel(i), n), 0, 380);
          this.betHold[i] = [{ value: p.bets[i], until: now + 380 }];
        }
      }
    }
    if (s.phase === 'handEnd' && p.phase !== 'handEnd' && s.result) {
      const r = s.result;
      const total = r.pots.reduce((a, x) => a + x.amount, 0);
      const D = r.uncontested ? 900 : 1900;
      this.potHold.push({ value: total, until: now + D });
      const won = s.committed.map((c, i) => r.net[i] + c);
      won.forEach((w, i) => {
        if (w <= 0) return;
        this.fly(w, this.spot('pot'), this.stackPos(rel(i), n), D, 700);
        this.stackHold[i] = [{ value: s.seats[i].stack - w, until: now + D + 700 }];
      });
    }
  }

  private layout() {
    const inp = this.input;
    if (!inp) return;
    const s = inp.state;
    const now = performance.now();
    const n = s.seats.length;
    const rel = (seat: number) => (seat - inp.my + n) % n;
    const p = this.prev;
    this.prev = s;
    const fresh = !p || s.dealId !== p.dealId;
    const dealing = !!p && s.dealId !== p.dealId && s.phase !== 'lobby';
    this.winCards.clear();
    if (s.phase === 'handEnd' && s.result && !s.result.uncontested) for (const pt of s.result.pots) for (const c of pt.best) this.winCards.add(c);
    const lifted = (c: number, pose: Pose): Pose => (this.winCards.has(c) ? { p: pose.p.clone().add(new THREE.Vector3(0, 0.08, 0)), q: pose.q, s: pose.s } : pose);
    const touched = new Set<Body>();
    if (fresh) { for (const b of [...this.faces, ...this.blinds]) this.hide(b); }

    // Dağıtım sırası: küçük körden başlayarak saat yönünde.
    const order: number[] = [];
    if (dealing) {
      let i = s.sbSeat;
      for (let c = 0; c < n; c++) { if (s.inHand[i]) order.push(i); i = (i + 1) % n; }
    }
    const deal = (seat: number, k: number): Anim | null => {
      const idx = order.indexOf(seat);
      if (idx < 0) return null;
      return { dur: 380, arc: 0.5, delay: 350 + (k * order.length + idx) * 120, from: this.deckPose(8) };
    };

    for (let seat = 0; seat < n; seat++) {
      const h = s.holes[seat] ?? [];
      const r = rel(seat);
      const mine = inp.seated && seat === inp.my;
      if (h.length === 0) {
        // Çekildi: kartlar çöpe (muck) uçar.
        if (p && !fresh && (p.holes[seat]?.length ?? 0) > 0) {
          (p.holes[seat] ?? []).forEach((c, k) => {
            const b = c >= 0 ? this.faces[c] : this.blinds[seat * 2 + k];
            if (!b.shown) return;
            this.retarget(b, this.muckPose(seat, k), { dur: 460, arc: 0.4 }, now);
            b.hideAt = now + 1100;
            touched.add(b);
          });
        }
        continue;
      }
      const myPoses = mine ? this.myPoses(true) : null;
      h.forEach((c, k) => {
        const blind = this.blinds[seat * 2 + k];
        if (c >= 0) {
          const b = this.faces[c];
          const to = myPoses ? myPoses[k] : lifted(c, this.holePose(r, n, k, true));
          if (!b.shown && blind.shown && !fresh) {
            // Showdown: kapalı kart yerinde döner.
            this.retarget(b, to, { dur: 560, arc: 0.55, delay: k * 90, from: this.poseOf(blind) }, now);
            this.hide(blind);
          } else this.retarget(b, to, deal(seat, k) ?? { dur: 300 }, now);
          touched.add(b);
        } else {
          this.retarget(blind, this.holePose(r, n, k, false), deal(seat, k) ?? { dur: 300 }, now);
          touched.add(blind);
        }
      });
    }

    const newBoard = p && !fresh ? s.board.length - p.board.length : 0;
    s.board.forEach((c, i) => {
      const b = this.faces[c];
      const to = lifted(c, this.boardPose(i));
      if (!b.shown && newBoard > 0) {
        const k = i - (s.board.length - newBoard);
        this.retarget(b, to, { dur: 620, arc: 0.75, delay: 260 + k * 200, from: this.deckPose(5) }, now);
      } else this.retarget(b, to, { dur: 280 }, now);
      touched.add(b);
    });

    for (const b of [...this.faces, ...this.blinds]) if (!touched.has(b) && !b.hideAt) this.hide(b);

    this.logo.visible = s.board.length === 0 || this.portrait;
    // Dağıtıcı düğmesi
    const live = s.phase !== 'lobby' && s.phase !== 'finished';
    if (live) {
      const r = rel(s.button);
      this.retarget(this.dealerBtn, { p: this.seatPoint(r, n, -1.05, 0.035, this.portrait ? -0.5 : -1.1), q: new THREE.Quaternion(), s: 1 }, { dur: 700, arc: 0.35 }, now);
    } else this.hide(this.dealerBtn);

    // Fiş yığınlarının yerleri
    for (let seat = 0; seat < 6; seat++) {
      if (seat >= n) { this.stackPiles[seat].visible = false; this.betPiles[seat].visible = false; continue; }
      const r = rel(seat);
      const f = this.seatFrame(r, n);
      this.stackPiles[seat].visible = true; this.betPiles[seat].visible = true;
      this.stackPiles[seat].position.copy(this.stackPos(r, n));
      this.stackPiles[seat].rotation.y = f.yaw;
      this.betPiles[seat].position.copy(this.betPos(r, n));
    }
    this.potPile.position.copy(this.spot('pot'));

    this.syncPiles(now);
  }

  private held(h: Hold[], now: number, live: number) {
    const x = h.find((v) => v.until > now);
    return x ? x.value : live;
  }

  private syncPiles(now: number) {
    const s = this.input?.state;
    if (!s) return;
    const n = s.seats.length;
    const lobby = s.phase === 'lobby';
    for (let i = 0; i < 6; i++) {
      const stack = i < n && !lobby && s.seats[i].type !== 'open' ? this.held(this.stackHold[i], now, s.seats[i].stack) : 0;
      if (stack !== this.stackAmt[i]) { this.stackAmt[i] = stack; this.fillPile(this.stackPiles[i], stack, 'stack', i * 13); }
      const bet = i < n ? this.held(this.betHold[i], now, s.bets[i]) : 0;
      if (bet !== this.betAmt[i]) { this.betAmt[i] = bet; this.fillPile(this.betPiles[i], bet, 'bet', i * 7); }
    }
    const pot = lobby ? 0 : this.held(this.potHold, now, s.pot);
    if (pot !== this.potAmt) { this.potAmt = pot; this.fillPile(this.potPile, pot, 'pot', 3); }
  }

  /** HTML etiketlerinin (isim kartı, bahis, pot) güncel değerleri. */
  shownPot() { return Math.max(0, this.potAmt); }

  /* ───────── çizim döngüsü ───────── */

  resize() {
    const w = Math.max(1, this.host.clientWidth), h = Math.max(1, this.host.clientHeight);
    this.width = w; this.height = h;
    this.renderer.setSize(w, h, false);
    this.ui = tableLayout('poker', w, h);
    this.setTable(this.ui.table.w / this.ui.table.h < 1.12);
    const cam = this.camera;
    cam.fov = 32;
    const dir = (this.portrait ? new THREE.Vector3(0, 0.93, 0.36) : new THREE.Vector3(0, 0.82, 0.57)).normalize();
    const [a, b] = this.portrait ? PORT : LAND;
    this.off = fitCamera(cam, dir, outline(a, b, this.portrait), this.ui.table, w, h);
    // Yeniden yerleşimde animasyon olmasın
    const keep = this.prev;
    this.layout();
    this.prev = keep;
    this.emitAnchors();
  }

  private project(v: THREE.Vector3): Anchor {
    const p = v.clone().project(this.camera);
    return { x: ((p.x + 1) / 2) * this.width, y: ((1 - p.y) / 2) * this.height };
  }

  private emitAnchors() {
    if (!this.cb.onLayout) return;
    const n = this.input?.state.seats.length ?? 6;
    const plates: Anchor[] = [];
    const bets: Anchor[] = [];
    const { plate, table, bar, stack } = this.ui;
    const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
    for (let r = 0; r < n; r++) {
      // Plaka kol dayamanın dış kenarına, masadan dışarı doğru yaslanır; çuhayı ve kartları örtmez.
      const e = this.project(this.seatPoint(r, n, 0, 0.3, RAIL_OUT));
      const i = this.project(this.seatPoint(r, n, 0, 0.3, 0));
      const len = Math.hypot(e.x - i.x, e.y - i.y) || 1;
      const x = e.x + ((e.x - i.x) / len) * plate.w * 0.42;
      const y = e.y + ((e.y - i.y) / len) * plate.h * 0.42;
      const maxY = stack ? table.y + table.h - plate.h / 2 : this.height - bar.h - 24 - plate.h / 2;
      plates.push({ x: clamp(x, plate.w / 2 + 6, this.width - plate.w / 2 - 6), y: clamp(y, table.y - plate.h / 2 - 2, maxY) });
      bets.push(this.project(this.betPos(r, n)));
    }
    // Pot etiketi fişlerin solunda durur; karşıdaki açılan kartları örtmez.
    const potV = this.spot('pot');
    potV.x -= 0.5;
    const [ta, tb] = this.portrait ? PORT : LAND;
    const corner = croupierSpot(ta, tb, this.portrait, RAIL_OUT);
    corner.y = 0.3;
    this.cb.onLayout({ croupier: this.project(corner), plates, bets, pot: this.project(potV), board: this.project(new THREE.Vector3(0, 0, this.boardPose(2).p.z - 1.05)) });
  }

  setActive(on: boolean) { if (on) this.start(); else this.stop(); }

  private start() {
    if (this.running || this.disposed) return;
    this.running = true;
    const loop = () => {
      if (!this.running) return;
      this.raf = requestAnimationFrame(loop);
      if (document.hidden) return;
      this.frame();
    };
    this.raf = requestAnimationFrame(loop);
  }
  private stop() { this.running = false; cancelAnimationFrame(this.raf); }

  private lastSeats = -1;
  private frame() {
    const now = performance.now();
    const inp = this.input;
    if (inp && inp.state.seats.length !== this.lastSeats) { this.lastSeats = inp.state.seats.length; this.emitAnchors(); }
    for (const b of [...this.faces, ...this.blinds]) {
      if (!b.shown) continue;
      if (b.hideAt && now >= b.hideAt) { this.hide(b); continue; }
      this.apply(b, now);
    }
    if (this.dealerBtn.shown) this.apply(this.dealerBtn, now);
    // Fiş uçuşları
    for (let i = this.flights.length - 1; i >= 0; i--) {
      const f = this.flights[i];
      const k = (now - f.t0) / f.dur;
      if (k < 0) continue;
      f.g.visible = true;
      const e = ease(Math.min(1, k));
      f.g.position.lerpVectors(f.from, f.to, e);
      f.g.position.y += Math.sin(Math.PI * e) * f.arc;
      if (k >= 1) { this.scene.remove(f.g); this.flights.splice(i, 1); }
    }
    this.syncPiles(now);
    // Kazanan beşli altın çerçeve alır, diğer açık kartlar kararır.
    const showdown = this.winCards.size > 0;
    const mine = inp?.seated ? inp.state.holes[inp.my] ?? [] : [];
    this.fronts.forEach((f, i) => {
      const win = this.winCards.has(i);
      this.rings[i].visible = win;
      (f.material as THREE.MeshBasicMaterial).color.setScalar(showdown && !win && !mine.includes(i) ? 0.55 : 1);
    });
    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    this.disposed = true;
    this.stop();
    this.table?.dispose();
    for (const d of this.disposables) d.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }
}
