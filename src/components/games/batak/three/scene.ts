import * as THREE from 'three';
import type { BatakState } from '@/lib/games/batak/types';
import { tableLayout, type TableLayout } from '@/components/games/cards/layout';
import {
  addLights, buildLogo, buildTable, cardKit, CH, croupierSpot, CW, fitCamera, makeRenderer, outline, RAIL_OUT, screenPoint,
} from '@/components/games/cards/tableKit';
import { chipTexture, chipTopTexture, dealerTexture } from '@/components/games/cards/textures';

/**
 * Batak masasının three.js sahnesi. React'ten bağımsızdır: `update()` ile durumu alır, her kart için
 * bir hedef konum hesaplar ve kartları o hedefe yay çizerek uçurur.
 *
 * Dünya: masa merkezi orijinde, çuha y = 0. Ekrandaki oyuncu (rel 0) +z tarafında, rel 1 solda (−x),
 * rel 2 karşıda (−z), rel 3 sağda (+x). Her koltuğun yerel ekseninde +z oyuncuya doğrudur.
 * Oyun saat yönünün tersine döner: benden sonraki koltuk (seat + 1) rel 3'tür, yani sağımda.
 */

/** Çuhanın yarı uzunlukları: yatay düzen ve dikey (90° dönmüş, daha tombul) düzen. */
const LAND: [number, number] = [6.3, 3.95];
const PORT: [number, number] = [5, 3.95];
const YAW = [0, -Math.PI / 2, Math.PI, Math.PI / 2];

export interface SceneInput {
  state: BatakState;
  /** Ekranın altındaki koltuk. */
  my: number;
  /** Kendi kartlarım biliniyor mu (oturuyor ve el yüklendi). */
  open: boolean;
  legal: Set<number>;
  myTurn: boolean;
  /** Eli masada açık duran koltuk (eşli oyunda ihalecinin ortağı), yoksa -1. */
  dummy: number;
  /** Sıra bendeyken hangi koltuğun elinden oynadığım: kendim ya da açık duran ortağım. */
  playSeat: number;
}

export interface Anchor { x: number; y: number }

interface Pose { p: THREE.Vector3; q: THREE.Quaternion; s: number }
interface Anim { dur: number; delay?: number; arc?: number; from?: Pose }

class Body {
  from: Pose;
  to: Pose;
  t0 = 0;
  dur = 0;
  arc = 0;
  shown = false;
  constructor(public obj: THREE.Object3D) {
    this.from = { p: new THREE.Vector3(), q: new THREE.Quaternion(), s: 1 };
    this.to = { p: new THREE.Vector3(), q: new THREE.Quaternion(), s: 1 };
    obj.visible = false;
  }
}

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const hash = (n: number) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

export class BatakScene {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(40, 1, 0.5, 80);
  private cards: Body[] = [];
  private fronts: THREE.Mesh[] = [];
  private blinds: Body[] = [];
  private dealerBtn: Body;
  private chipGroups: THREE.Group[] = [];
  private chipMats: { side: THREE.Material; top: THREE.Material }[] = [];
  private chipGeo = new THREE.CylinderGeometry(0.27, 0.27, 0.07, 32);
  private chipCount = [-1, -1, -1, -1];
  private raycaster = new THREE.Raycaster();
  private pointer = new THREE.Vector2(-9, -9);
  private hovered = -1;
  private input: SceneInput | null = null;
  private lastDeal = -1;
  private raf = 0;
  private running = false;
  private disposed = false;
  private downAt: { x: number; y: number } | null = null;
  private disposables: { dispose: () => void }[] = [];
  private width = 1;
  /** Dikey ekranda masa 90° döner; uzun kenar ekranın boyuna gelir. */
  private portrait = false;
  /** Kameranın baktığı yönün tersi (birim vektör). */
  private dir = new THREE.Vector3(0, 0.82, 0.57).normalize();
  private table: ReturnType<typeof buildTable> | null = null;
  private logo: THREE.Mesh;
  private ui: TableLayout = tableLayout('batak', 1, 1);
  private off = { ox: 0, oy: 0 };
  private height = 1;

  constructor(
    private host: HTMLElement,
    private cb: { onPick: (card: number) => void; onHover?: (card: number) => void; onLayout?: (a: Anchor[], croupier: Anchor) => void },
  ) {
    const r = makeRenderer(host, 'bk-canvas');
    this.renderer = r;
    addLights(this.scene);
    this.logo = buildLogo(r, 'BATAK', 4, this.disposables);
    this.scene.add(this.logo);
    this.buildCards();
    this.dealerBtn = this.buildDealer();
    this.buildChips();

    r.domElement.addEventListener('pointermove', this.onMove);
    r.domElement.addEventListener('pointerdown', this.onDown);
    r.domElement.addEventListener('pointerup', this.onUp);
    r.domElement.addEventListener('pointerleave', this.onLeave);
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
    this.table = buildTable(this.renderer, a, b, ['#1f8a58', '#0b4a30'], 1.5, '#3a0d18');
    this.table.group.rotation.y = portrait ? Math.PI / 2 : 0;
    this.scene.add(this.table.group);
  }

  private buildCards() {
    const { faces, backMat, make } = cardKit(this.renderer, this.disposables);
    for (let i = 0; i < 52; i++) {
      const mat = new THREE.MeshBasicMaterial({ map: faces[i] });
      this.disposables.push(mat);
      const { g, f } = make(mat);
      this.scene.add(g);
      f.userData.card = i;
      this.fronts.push(f);
      this.cards.push(new Body(g));
    }
    for (let i = 0; i < 52; i++) { const { g } = make(backMat); this.scene.add(g); this.blinds.push(new Body(g)); }
  }

  private buildDealer() {
    const tex = dealerTexture(this.renderer);
    const geo = new THREE.CylinderGeometry(0.3, 0.3, 0.06, 40);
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
    const defs: [string, string][] = [['#b3121f', '10'], ['#1d4fb8', '50'], ['#141414', '100'], ['#1f8a4c', '25']];
    for (const [color, label] of defs) {
      const sideT = chipTexture(this.renderer, color);
      const topT = chipTopTexture(this.renderer, color, label);
      const side = new THREE.MeshLambertMaterial({ map: sideT });
      const top = new THREE.MeshLambertMaterial({ map: topT });
      this.chipMats.push({ side, top });
      this.disposables.push(sideT, topT, side, top);
    }
    this.disposables.push(this.chipGeo);
    for (let i = 0; i < 4; i++) { const g = new THREE.Group(); this.scene.add(g); this.chipGroups.push(g); }
  }

  /* ───────── koltuk çerçevesi ───────── */

  /** Koltuk masanın uzun ekseninin ucunda mı (merkezden uzak). */
  private far(rel: number) { return (rel % 2 === 1) !== this.portrait; }
  private seatD(rel: number) { return this.far(rel) ? (this.portrait ? PORT : LAND)[0] - 0.55 : LAND[1] - 0.4; }

  private seatPoint(rel: number, lx: number, ly: number, lz: number) {
    const y = YAW[rel];
    return new THREE.Vector3(lx * Math.cos(y) + lz * Math.sin(y), ly, -lx * Math.sin(y) + lz * Math.cos(y));
  }
  private quat(x: number, y: number, z: number) {
    return new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z, 'YXZ'));
  }
  private faceUp(yaw: number) { return this.quat(-Math.PI / 2, yaw, 0); }
  private faceDown(yaw: number) { return this.quat(Math.PI / 2, yaw, 0); }

  /** Desteyi kurpiyer tutar: kartlar onun önünden uçar. */
  private deckPose(k: number): Pose {
    const [a, b] = this.portrait ? PORT : LAND;
    const p = croupierSpot(a, b, this.portrait, -0.75);
    p.y = 0.3 + k * 0.0045;
    return { p, q: this.faceDown(0), s: 0.9 };
  }
  private fanPose(rel: number, i: number, n: number): Pose {
    const mid = (n - 1) / 2;
    const side = this.far(rel);
    const spread = side ? 0.22 : 0.24;
    const lx = (i - mid) * spread;
    const lz = this.seatD(rel) - 0.25 + (i - mid) * 0.014;
    const ly = (side ? 0.5 : 0.78) - Math.abs(i - mid) ** 2 * 0.0035;
    // Kartlar oyuncuya dönük, geriye yaslanmış yelpaze; bize sırtları görünür. Yandakiler bize
    // yandan bakmasın diye masaya daha yatık tutulur.
    const q = this.quat(side ? -1.08 : -0.42, YAW[rel], -(i - mid) * 0.06);
    return { p: this.seatPoint(rel, lx, ly, lz), q, s: 0.8 };
  }
  private trickPose(rel: number, order: number, card: number): Pose {
    const off = this.far(rel) ? 1.55 : 1.1;
    const p = this.seatPoint(rel, (hash(card) - 0.5) * 0.18, 0.012 + order * 0.006, off);
    return { p, q: this.faceUp((hash(card + 7) - 0.5) * 0.14), s: 1.5 };
  }
  /** Masaya açılan el. Kartlar yatmaz, bize doğru kalkar: karşıdaki elin sayıları da rahat okunur. */
  private openPoses(rel: number, hand: number[]): Pose[] {
    const { dir, portrait } = this;
    const q = this.quat(-Math.asin(dir.y), 0, 0);
    const up = new THREE.Vector3(0, dir.z, -dir.y);
    const n = hand.length;
    const half = Math.ceil(n / 2);
    const side = rel % 2 === 1;
    const suit = (x: number) => Math.floor(x / 13);
    // Her kartın panel üzerindeki yeri (x sağa, y yukarı).
    const at: [number, number][] = [];
    let s: number;
    let c: THREE.Vector3;
    if (side && portrait) {
      // İki sütun; sütunlar çok uzamıyorsa bir renk ikiye bölünmez.
      s = 0.95; c = new THREE.Vector3(rel === 1 ? -2.9 : 2.9, 0.4, -0.2);
      const tall = (k: number) => Math.max(k, n - k);
      const cut = hand.map((_, i) => i).filter((i) => i > 0 && suit(hand[i]) !== suit(hand[i - 1])).sort((x, y) => tall(x) - tall(y))[0];
      const split = cut !== undefined && tall(cut) <= 8 ? cut : half;
      const rows = tall(split);
      const step = Math.min(0.66, 3.96 / Math.max(1, rows - 1));
      hand.forEach((_, i) => { const col = i < split ? 0 : 1; at.push([(col - 0.5) * 0.95, ((rows - 1) / 2 - (i - col * split)) * step]); });
    } else if (side) {
      // Her renk ayrı sırada, briçteki yer eli gibi; sıralar soldan hizalı.
      s = 0.92; c = new THREE.Vector3(rel === 1 ? -4 : 4.3, 0.45, -0.1);
      const suits = [...new Set(hand.map(suit))];
      const longest = Math.max(...suits.map((su) => hand.filter((x) => suit(x) === su).length));
      const gap = Math.min(0.46, (3.1 - CW * s) / Math.max(1, longest - 1));
      hand.forEach((x, i) => {
        const row = suits.indexOf(suit(x));
        const first = hand.findIndex((y) => suit(y) === suits[row]);
        at.push([(i - first - (longest - 1) / 2) * gap, ((suits.length - 1) / 2 - row) * 0.82]);
      });
    } else {
      s = 1.15; c = rel === 2 ? new THREE.Vector3(0, 0.5, portrait ? -3.77 : -3) : new THREE.Vector3(0, 1.1, portrait ? 4 : 3.7);
      const top = n - half;
      hand.forEach((_, i) => {
        if (!portrait || n < 5) at.push([(i - (n - 1) / 2) * (portrait ? 0.86 : 0.62), 0]);
        else if (i < top) at.push([(i - (top - 1) / 2) * 0.86, 0.49]);
        else at.push([(i - top - (half - 1) / 2) * 0.86, -0.49]);
      });
    }
    // Eğik panelin alt sırası çuhanın içine girmesin: kartlar kameraya doğru çekilip aynı oranda
    // küçültülür. Ekrandaki yerleri ve boyları değişmez, yalnızca masanın üstüne çıkarlar.
    const eye = this.camera.position;
    const low = c.y + up.y * (Math.min(...at.map((a) => a[1])) - (CH * s) / 2);
    const near = low < 0.05 ? (eye.y - 0.05) / (eye.y - low) : 1;
    return hand.map((card, i) => {
      const legal = this.input?.myTurn && this.input.legal.has(card);
      const hot = legal && card === this.hovered;
      const p = c.clone().addScaledVector(up, at[i][1] + (legal ? 0.1 : 0) + (hot ? 0.12 : 0)).addScaledVector(dir, i * 0.012 + (hot ? 0.2 : 0));
      p.x += at[i][0];
      return { p: p.sub(eye).multiplyScalar(near).add(eye), q, s: s * near };
    });
  }
  private pilePose(rel: number, j: number, k: number, card: number): Pose {
    // Dar uçta (dikey masada benim önüm) desteler iki sıraya bölünür, çuhadan taşmaz.
    const per = this.portrait && this.far(rel) ? 6 : 13;
    const lx = 1.55 + (j % per) * 0.3;
    const lz = this.seatD(rel) - 1.35 - Math.floor(j / per) * 0.6;
    const p = this.seatPoint(rel, lx, 0.012 + k * 0.009 + j * 0.004, lz);
    const yaw = YAW[rel] + (j % 2 ? 0.12 : -0.08) + (hash(card) - 0.5) * 0.08;
    return { p, q: this.faceDown(yaw), s: 0.9 };
  }

  /** Kendi elim: kameraya bağlı, ekranın altında yelpaze. */
  private handPoses(hand: number[]): Pose[] {
    const cam = this.camera;
    cam.updateMatrixWorld();
    const { hand: area } = this.ui;
    const dist = 5;
    const n = hand.length;
    const cy = this.height - area.bottom - area.h / 2;
    const at = screenPoint(cam, this.off, this.width, this.height, area.cx, cy, dist);
    const maxW = area.w * at.unit;
    // Kartın sol sütunu (sayı) hep görünsün: sığmıyorsa kartlar küçülür, iç içe girmez.
    const scale = Math.min((area.h * 0.9 * at.unit) / CH, maxW / (CW * (1 + Math.max(0, n - 1) * 0.37)));
    const w = CW * scale;
    const spacing = n > 1 ? Math.min(w * 0.62, (maxW - w) / (n - 1)) : 0;
    const mid = (n - 1) / 2;
    const baseY = at.y - (area.h * at.unit - CH * scale) / 2;
    return hand.map((card, i) => {
      const d = i - mid;
      let y = baseY;
      // Kartlar arası derinlik payı, kaldırılan kartın komşusunun arkasına kaymasını önleyecek kadar büyük.
      let z = -dist + i * 0.02;
      const legal = this.input?.myTurn && this.input.legal.has(card);
      if (legal) y += CH * scale * 0.07;
      if (card === this.hovered && legal) { y += CH * scale * 0.1; z += 0.15; }
      // Kameraya yaklaşan kartın ekrandaki yeri kaymasın diye konumu da orantılanır.
      const near = -z / dist;
      const local = new THREE.Vector3((at.x + d * spacing) * near, y * near, z);
      const p = local.applyMatrix4(cam.matrixWorld);
      const lq = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, 0));
      const q = cam.quaternion.clone().multiply(lq);
      return { p, q, s: scale };
    });
  }

  /* ───────── hedefler ve animasyon ───────── */

  private retarget(b: Body, to: Pose, a: Anim, now: number) {
    if (!b.shown) {
      const from = a.from ?? to;
      b.from = { p: from.p.clone(), q: from.q.clone(), s: from.s };
      b.to = { p: to.p.clone(), q: to.q.clone(), s: to.s };
      b.t0 = now + (a.delay ?? 0); b.dur = a.from ? a.dur : 0; b.arc = a.arc ?? 0;
      b.shown = true; b.obj.visible = true;
      this.apply(b, now);
      return;
    }
    const same = b.to.p.distanceToSquared(to.p) < 1e-7 && b.to.q.angleTo(to.q) < 1e-4 && Math.abs(b.to.s - to.s) < 1e-4;
    if (same && !a.from) return;
    // Şu anki görünür konumdan yeni hedefe
    const cur = a.from ?? { p: b.obj.position.clone(), q: b.obj.quaternion.clone(), s: b.obj.scale.x };
    b.from = { p: cur.p.clone(), q: cur.q.clone(), s: cur.s };
    b.to = { p: to.p.clone(), q: to.q.clone(), s: to.s };
    b.t0 = now + (a.delay ?? 0); b.dur = a.dur; b.arc = a.arc ?? 0;
  }

  private hide(b: Body) { b.shown = false; b.obj.visible = false; }

  private apply(b: Body, now: number) {
    const k = b.dur <= 0 ? 1 : Math.min(1, Math.max(0, (now - b.t0) / b.dur));
    const e = ease(k);
    b.obj.position.lerpVectors(b.from.p, b.to.p, e);
    if (b.arc) b.obj.position.y += Math.sin(Math.PI * e) * b.arc;
    b.obj.quaternion.slerpQuaternions(b.from.q, b.to.q, e);
    const s = b.from.s + (b.to.s - b.from.s) * e;
    b.obj.scale.setScalar(s);
  }

  update(input: SceneInput) {
    const moved = this.input?.dummy !== input.dummy || this.input?.my !== input.my;
    this.input = input;
    this.layout();
    if (moved) this.emitAnchors();
  }

  private layout() {
    const inp = this.input;
    if (!inp) return;
    const s = inp.state;
    const now = performance.now();
    const rel = (seat: number) => (inp.my - seat + 4) % 4; // saat yönünün tersi: sıradaki oyuncu sağda
    const fresh = s.dealId !== this.lastDeal && s.phase !== 'lobby';
    // Yeni el: kartlar dağıtanın önündeki desteden tek tek uçar (sayfa sonradan açıldıysa yalnızca ihale sırasında).
    const dealing = fresh && (this.lastDeal !== -1 || s.phase === 'bidding');
    const first = this.lastDeal === -1;
    this.lastDeal = s.dealId;
    const dRel = rel(s.dealer);
    const touched = new Set<Body>();
    const deck = (order: number) => this.deckPose(51 - order);
    const deal = (seatRel: number, k: number): Anim | null => {
      if (!dealing) return null;
      // Dağıtan sağındaki oyuncudan başlar (saat yönünün tersi).
      const order = k * 4 + ((dRel - seatRel + 3) % 4);
      return { dur: 380, arc: 0.45, delay: 250 + order * 34, from: deck(order) };
    };

    if (fresh) { for (const b of this.cards) this.hide(b); for (const b of this.blinds) this.hide(b); }

    // Eller
    for (let seat = 0; seat < 4; seat++) {
      const r = rel(seat);
      const hand = s.hands[seat] ?? [];
      const known = seat === inp.my && inp.open;
      if (known) {
        const poses = this.handPoses(hand);
        hand.forEach((c, i) => {
          if (c < 0) return;
          const b = this.cards[c];
          this.retarget(b, poses[i], deal(r, i) ?? { dur: 220 }, now);
          touched.add(b);
        });
      } else if (hand.some((c) => c >= 0)) {
        // Yer eli: koz seçilince kartlar yelpazeden tek tek açılıp masaya dizilir.
        const poses = this.openPoses(r, hand);
        hand.forEach((c, i) => {
          if (c < 0) return;
          const b = this.cards[c];
          const reveal: Anim | null = !b.shown && !first ? { dur: 620, arc: 0.8, delay: 120 + i * 55, from: this.fanPose(r, i, hand.length) } : null;
          this.retarget(b, poses[i], reveal ?? { dur: 220 }, now);
          touched.add(b);
        });
      } else {
        hand.forEach((_, i) => {
          const b = this.blinds[seat * 13 + i];
          if (!b) return;
          this.retarget(b, this.fanPose(r, i, hand.length), deal(r, i) ?? { dur: 260 }, now);
          touched.add(b);
        });
      }
    }

    // Yerdeki el
    s.trick.forEach((t, order) => {
      const b = this.cards[t.card];
      const r = rel(t.seat);
      const to = this.trickPose(r, order, t.card);
      if (!b.shown) {
        // Rakip kartı elinden uçarak gelir (yüzü kapalı başlar, havada döner).
        const n = (s.hands[t.seat]?.length ?? 0) + 1;
        const from = this.fanPose(r, Math.floor(n / 2), n);
        this.retarget(b, to, { dur: 460, arc: 0.9, from: { ...from, s: 0.85 } }, now);
      } else {
        this.retarget(b, to, { dur: 430, arc: 0.75 }, now);
      }
      touched.add(b);
    });

    // Alınan eller, kazananın önünde kapalı desteler
    const perSeat = [0, 0, 0, 0];
    (s.history ?? []).forEach((tr) => {
      // Açık elin aldıkları ihalecinin önünde toplanır; yer elinin önü boş kalır.
      const owner = tr.winner === inp.dummy ? (tr.winner + 2) % 4 : tr.winner;
      const r = rel(owner);
      const j = perSeat[owner]++;
      tr.cards.forEach((t, k) => {
        const b = this.cards[t.card];
        const to = this.pilePose(r, j, k, t.card);
        if (!b.shown) this.retarget(b, to, { dur: 0 }, now);
        else this.retarget(b, to, { dur: 560, arc: 0.5, delay: k * 60 }, now);
        touched.add(b);
      });
    });

    for (const b of this.cards) if (!touched.has(b)) this.hide(b);
    for (const b of this.blinds) if (!touched.has(b)) this.hide(b);

    // Dağıtıcı düğmesi
    if (s.phase !== 'lobby') {
      const p = s.dealer === inp.dummy && s.hands[s.dealer]?.some((c) => c >= 0) && !(inp.open && s.dealer === inp.my)
        ? this.buttonBeside(dRel)
        : this.seatPoint(dRel, -1.15, 0.04, this.seatD(dRel) - 1.25);
      this.retarget(this.dealerBtn, { p, q: new THREE.Quaternion(), s: 1 }, { dur: 600, arc: 0.3 }, now);
    } else this.hide(this.dealerBtn);

    this.layoutChips(s, rel);
  }

  /** Dağıtan yer eliyse düğme açık kartların altında kalmaz, yanına konur. */
  private buttonBeside(rel: number) {
    const side = rel % 2 === 1;
    // Dikey masada solda benim fişlerim durur; düğme onların sağına konur.
    if (side) return this.seatPoint(rel, (rel === 1 ? 1 : -1) * (this.portrait ? 3.5 : 2.75), 0.04, this.portrait ? (rel === 1 ? 1.5 : 2.4) : 3.6);
    return this.seatPoint(rel, (rel === 2 ? 1 : -1) * (this.portrait ? 2.6 : 4.9), 0.04, this.portrait ? 2.1 : 1.9);
  }

  /** Puan kadar fiş: her 10 puan bir fiş, en çok 4 sütun. */
  private layoutChips(s: BatakState, rel: (seat: number) => number) {
    for (let seat = 0; seat < 4; seat++) {
      const n = s.phase === 'lobby' || s.seats[seat]?.type === 'open' ? 0 : Math.min(48, Math.max(0, Math.round((s.score[seat] ?? 0) / 10)) + 4);
      const g = this.chipGroups[seat];
      const r = rel(seat);
      const base = this.seatPoint(r, -2.35, 0, this.seatD(r) - 1.25);
      g.position.copy(base);
      g.visible = seat !== this.input?.dummy || (this.input.open && seat === this.input.my);
      g.rotation.y = YAW[r];
      if (n === this.chipCount[seat]) continue;
      const grow = n > this.chipCount[seat] && this.chipCount[seat] >= 0;
      this.chipCount[seat] = n;
      while (g.children.length) g.remove(g.children[0]);
      for (let i = 0; i < n; i++) {
        const col = Math.floor(i / 12);
        const m = this.chipMats[col % this.chipMats.length];
        const c = new THREE.Mesh(this.chipGeo, [m.side, m.top, m.side]);
        const h = i % 12;
        c.position.set((col % 2) * 0.6 - 0.3 + (hash(i + seat) - 0.5) * 0.03, 0.04 + h * 0.072, Math.floor(col / 2) * 0.6 + (hash(i * 3) - 0.5) * 0.03);
        c.rotation.y = hash(i + 11) * 6.28;
        c.castShadow = true; c.receiveShadow = true;
        if (grow && i >= n - 3) c.userData.drop = performance.now() + (i - (n - 3)) * 90;
        g.add(c);
      }
    }
  }

  /* ───────── etkileşim ───────── */

  private pick(e: PointerEvent) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
    const inp = this.input;
    if (!inp || !inp.open) return -1;
    // Kendi elim ve sıra ondayken ortağımın açık eli.
    const mine = new Set([...(inp.state.hands[inp.my] ?? []), ...(inp.myTurn ? inp.state.hands[inp.playSeat] ?? [] : [])]);
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const targets = this.fronts.filter((f) => mine.has(f.userData.card as number) && (f.parent as THREE.Object3D).visible);
    const hits = this.raycaster.intersectObjects(targets, false);
    // Üst üste binen kartlarda en öndeki (kameraya en yakın) kazanır.
    return hits.length ? (hits[0].object.userData.card as number) : -1;
  }

  private onMove = (e: PointerEvent) => {
    const c = this.pick(e);
    if (c !== this.hovered) {
      this.hovered = c;
      this.cb.onHover?.(c);
      this.layout();
    }
    const ok = c >= 0 && this.input?.myTurn && this.input.legal.has(c);
    this.renderer.domElement.style.cursor = c < 0 ? 'default' : ok ? 'pointer' : 'not-allowed';
  };
  private onDown = (e: PointerEvent) => { this.downAt = { x: e.clientX, y: e.clientY }; };
  private onUp = (e: PointerEvent) => {
    const d = this.downAt; this.downAt = null;
    if (!d || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 12) return;
    const c = this.pick(e);
    if (c >= 0) this.cb.onPick(c);
  };
  private onLeave = () => { if (this.hovered !== -1) { this.hovered = -1; this.layout(); } };

  /* ───────── çizim döngüsü ───────── */

  resize() {
    const w = Math.max(1, this.host.clientWidth), h = Math.max(1, this.host.clientHeight);
    this.width = w; this.height = h;
    this.renderer.setSize(w, h, false);
    this.ui = tableLayout('batak', w, h);
    this.setTable(this.ui.table.w / this.ui.table.h < 1.12);
    const cam = this.camera;
    cam.fov = 32;
    const dir = this.dir = (this.portrait ? new THREE.Vector3(0, 0.93, 0.36) : new THREE.Vector3(0, 0.82, 0.57)).normalize();
    const [a, b] = this.portrait ? PORT : LAND;
    this.off = fitCamera(cam, dir, outline(a, b, this.portrait), this.ui.table, w, h);
    this.layout();
    this.emitAnchors();
  }

  /** HTML isim kartlarının ekran konumları (rel sırasıyla). */
  private emitAnchors() {
    if (!this.cb.onLayout) return;
    const inp = this.input;
    const openRel = inp && inp.dummy >= 0 && inp.state.hands[inp.dummy]?.some((c) => c >= 0) ? (inp.my - inp.dummy + 4) % 4 : -1;
    const out: Anchor[] = [];
    const { plate, table } = this.ui;
    const [a, b] = this.portrait ? [PORT[1], PORT[0]] : LAND;
    const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
    for (let r = 0; r < 4; r++) {
      // Plaka kol dayamanın dış kenarına, masadan dışarı doğru yaslanır.
      const v = this.seatPoint(r, 0, 0.3, (r % 2 ? a : b) + RAIL_OUT).project(this.camera);
      const x = ((v.x + 1) / 2) * this.width + (r === 1 ? -1 : r === 3 ? 1 : 0) * plate.w * 0.42;
      let y = ((1 - v.y) / 2) * this.height - (r === 2 ? plate.h * 0.42 : 0);
      // Dikey masada yandaki plaka çuhaya taşar; o oyuncunun eli açıksa kartların üstüne çıkar.
      if (this.portrait && r === openRel && r % 2) y = ((1 - new THREE.Vector3(0, 0.4, -3.3).project(this.camera).y) / 2) * this.height - plate.h * 0.55;
      out.push({ x: clamp(x, plate.w / 2 + 6, this.width - plate.w / 2 - 6), y: Math.max(table.y - plate.h / 2 - 2, y) });
    }
    const [ta, tb] = this.portrait ? PORT : LAND;
    const spot = croupierSpot(ta, tb, this.portrait, RAIL_OUT);
    spot.y = 0.3;
    spot.project(this.camera);
    this.cb.onLayout(out, { x: ((spot.x + 1) / 2) * this.width, y: ((1 - spot.y) / 2) * this.height });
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

  private frame() {
    const now = performance.now();
    for (const b of this.cards) if (b.shown) this.apply(b, now);
    for (const b of this.blinds) if (b.shown) this.apply(b, now);
    if (this.dealerBtn.shown) this.apply(this.dealerBtn, now);
    const inp = this.input;
    // Sıra bendeyken oynanabilir kartlar öne çıkar, oynanamayanlar kararır.
    if (inp) {
      const turn = inp.myTurn;
      const mine = new Set(turn ? inp.state.hands[inp.playSeat] ?? [] : []);
      // Ortağımın elinden oynarken kendi elim hafifçe geri çekilir; göz doğru ele gitsin.
      const rest = new Set(turn && inp.playSeat !== inp.my ? inp.state.hands[inp.my] ?? [] : []);
      this.fronts.forEach((f, i) => {
        const v = rest.has(i) ? 0.72 : mine.has(i) && !inp.legal.has(i) ? 0.55 : 1;
        (f.material as THREE.MeshBasicMaterial).color.setScalar(v);
      });
    }
    // Fişler düşerek gelir
    for (const g of this.chipGroups) {
      for (const c of g.children) {
        const at = c.userData.drop as number | undefined;
        if (!at) continue;
        const k = Math.min(1, Math.max(0, (now - at) / 380));
        c.visible = now >= at;
        c.userData.baseY ??= c.position.y;
        c.position.y = (c.userData.baseY as number) + (1 - ease(k)) * 1.4;
        if (k >= 1) { c.position.y = c.userData.baseY as number; delete c.userData.drop; }
      }
    }
    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    this.disposed = true;
    this.stop();
    const el = this.renderer.domElement;
    el.removeEventListener('pointermove', this.onMove);
    el.removeEventListener('pointerdown', this.onDown);
    el.removeEventListener('pointerup', this.onUp);
    el.removeEventListener('pointerleave', this.onLeave);
    this.table?.dispose();
    for (const d of this.disposables) d.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    el.remove();
  }
}
