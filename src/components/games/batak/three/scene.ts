import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { BatakState } from '@/lib/games/batak/types';
import {
  cardTextures, carpetTexture, chipTexture, chipTopTexture, dealerTexture, feltTexture, glowTexture, noiseTexture, woodTexture,
} from './textures';

/**
 * Batak masasının three.js sahnesi. React'ten bağımsızdır: `update()` ile durumu alır, her kart için
 * bir hedef konum hesaplar ve kartları o hedefe yay çizerek uçurur.
 *
 * Dünya: masa merkezi orijinde, çuha y = 0. Ekrandaki oyuncu (rel 0) +z tarafında, rel 1 solda (−x),
 * rel 2 karşıda (−z), rel 3 sağda (+x). Her koltuğun yerel ekseninde +z oyuncuya doğrudur.
 * Oyun saat yönünün tersine döner: benden sonraki koltuk (seat + 1) rel 3'tür, yani sağımda.
 */

export const CW = 0.95;
export const CH = 1.33;
const FELT_A = 6.3;
const FELT_B = 3.95;
const RAIL_R = 0.42;
const YAW = [0, -Math.PI / 2, Math.PI, Math.PI / 2];
const SEAT_D = [3.55, 5.75, 3.55, 5.75];

export interface SceneInput {
  state: BatakState;
  /** Ekranın altındaki koltuk. */
  my: number;
  /** Kendi kartlarım biliniyor mu (oturuyor ve el yüklendi). */
  open: boolean;
  legal: Set<number>;
  myTurn: boolean;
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

function stadium(a: number, b: number, segs = 48) {
  const L = a - b;
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i <= segs; i++) { const t = -Math.PI / 2 + (Math.PI * i) / segs; pts.push(new THREE.Vector2(L + b * Math.cos(t), b * Math.sin(t))); }
  for (let i = 0; i <= segs; i++) { const t = Math.PI / 2 + (Math.PI * i) / segs; pts.push(new THREE.Vector2(-L + b * Math.cos(t), b * Math.sin(t))); }
  return pts;
}

function cardGeometry() {
  const s = new THREE.Shape();
  const w = CW, h = CH, r = 0.06;
  s.moveTo(-w / 2 + r, -h / 2);
  s.lineTo(w / 2 - r, -h / 2); s.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + r);
  s.lineTo(w / 2, h / 2 - r); s.quadraticCurveTo(w / 2, h / 2, w / 2 - r, h / 2);
  s.lineTo(-w / 2 + r, h / 2); s.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - r);
  s.lineTo(-w / 2, -h / 2 + r); s.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + r, -h / 2);
  const g = new THREE.ShapeGeometry(s, 4);
  const pos = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < pos.count; i++) uv.setXY(i, (pos.getX(i) + w / 2) / w, (pos.getY(i) + h / 2) / h);
  uv.needsUpdate = true;
  return g;
}

export class BatakScene {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(40, 1, 0.1, 200);
  private cards: Body[] = [];
  private fronts: THREE.Mesh[] = [];
  private blinds: Body[] = [];
  private dealerBtn: Body;
  private chipGroups: THREE.Group[] = [];
  private chipMats: { side: THREE.Material; top: THREE.Material }[] = [];
  private chipGeo = new THREE.CylinderGeometry(0.27, 0.27, 0.07, 32);
  private chipCount = [-1, -1, -1, -1];
  private glows: THREE.Sprite[] = [];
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
  private tableGroup = new THREE.Group();
  private height = 1;

  constructor(
    private host: HTMLElement,
    private cb: { onPick: (card: number) => void; onHover?: (card: number) => void; onLayout?: (a: Anchor[]) => void },
  ) {
    const r = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.08;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    r.domElement.className = 'bk-canvas';
    host.appendChild(r.domElement);
    this.renderer = r;

    const pmrem = new THREE.PMREMGenerator(r);
    const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environment = env;
    this.scene.environmentIntensity = 0.32;
    this.disposables.push(env, pmrem);

    this.scene.background = new THREE.Color('#070404');
    // Sis kamera mesafesine göre resize() içinde ayarlanır: masa hep net, oda karanlıkta kalır.
    this.scene.fog = new THREE.Fog('#070404', 18, 48);

    this.buildRoom();
    this.buildTable();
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

  private buildRoom() {
    const s = this.scene;
    s.add(new THREE.HemisphereLight('#ffe2b8', '#160806', 0.55));

    // Masanın üstündeki sarkıt lamba: sıcak, yumuşak kenarlı bir ışık konisi.
    const spot = new THREE.SpotLight('#ffe9c7', 420, 40, 0.62, 0.55, 1.6);
    spot.position.set(0, 13, 0.6);
    spot.target.position.set(0, 0, 0.3);
    spot.castShadow = true;
    spot.shadow.mapSize.set(2048, 2048);
    spot.shadow.bias = -0.0004;
    spot.shadow.normalBias = 0.02;
    spot.shadow.radius = 5;
    spot.shadow.camera.near = 6; spot.shadow.camera.far = 20;
    s.add(spot, spot.target);

    // Arka plandaki makinelerden gelen kırmızı ve mavi yansımalar.
    const warm = new THREE.PointLight('#ff6a3c', 30, 30, 1.6); warm.position.set(-11, 3, -9); s.add(warm);
    const cool = new THREE.PointLight('#4a6dff', 22, 30, 1.6); cool.position.set(12, 3, -8); s.add(cool);
    const front = new THREE.PointLight('#ffd7a0', 14, 20, 1.6); front.position.set(0, 5, 10); s.add(front);

    const carpet = carpetTexture(this.renderer);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(120, 120), new THREE.MeshStandardMaterial({ map: carpet, color: '#4a3e3c', roughness: 1 }));
    floor.rotation.x = -Math.PI / 2; floor.position.y = -3.2; floor.receiveShadow = true;
    s.add(floor);
    this.disposables.push(carpet, floor.geometry, floor.material as THREE.Material);

    // Uzaktaki kumarhane ışıkları (bokeh).
    const glow = glowTexture(this.renderer);
    this.disposables.push(glow);
    const colors = ['#ffcc66', '#ff4d5e', '#5f8bff', '#c77dff', '#ffd98a', '#ff8a3d', '#4de1c1'];
    for (let i = 0; i < 46; i++) {
      const m = new THREE.SpriteMaterial({ map: glow, color: colors[i % colors.length], transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
      const sp = new THREE.Sprite(m);
      const ang = -Math.PI * 0.95 + hash(i) * Math.PI * 0.9;
      const rad = 24 + hash(i + 9) * 14;
      sp.position.set(Math.cos(ang) * rad, 0.5 + hash(i + 3) * 9, Math.sin(ang) * rad * 0.8 - 6);
      const sc = 1.4 + hash(i + 5) * 3.6;
      sp.scale.set(sc, sc, 1);
      sp.userData.phase = hash(i + 1) * 6.28;
      s.add(sp);
      this.glows.push(sp);
      this.disposables.push(m);
    }
  }

  private buildTable() {
    this.scene.add(this.tableGroup);
    const s = this.scene;
    const felt = feltTexture(this.renderer, FELT_A * 2, FELT_B * 2);
    const fnoise = noiseTexture(this.renderer, 256, 30);
    const outline = stadium(FELT_A, FELT_B);
    const feltGeo = new THREE.ShapeGeometry(new THREE.Shape(outline), 6);
    const pos = feltGeo.attributes.position, uv = feltGeo.attributes.uv;
    for (let i = 0; i < pos.count; i++) uv.setXY(i, (pos.getX(i) + FELT_A) / (2 * FELT_A), (pos.getY(i) + FELT_B) / (2 * FELT_B));
    const feltMat = new THREE.MeshStandardMaterial({ map: felt, roughness: 0.92, roughnessMap: fnoise, bumpMap: fnoise, bumpScale: 0.4 });
    const top = new THREE.Mesh(feltGeo, feltMat);
    top.rotation.x = -Math.PI / 2;
    top.receiveShadow = true;
    this.tableGroup.add(top);

    // Ahşap kuşak
    const wood = woodTexture(this.renderer);
    const woodMat = new THREE.MeshPhysicalMaterial({ map: wood, color: '#a8653a', roughness: 0.32, clearcoat: 0.9, clearcoatRoughness: 0.12 });
    const band = new THREE.Shape(stadium(FELT_A + 0.32, FELT_B + 0.32));
    band.holes.push(new THREE.Path(stadium(FELT_A, FELT_B).reverse()));
    const bandGeo = new THREE.ExtrudeGeometry(band, { depth: 0.08, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 2, curveSegments: 6 });
    const bandMesh = new THREE.Mesh(bandGeo, woodMat);
    bandMesh.rotation.x = -Math.PI / 2; bandMesh.position.y = -0.02;
    bandMesh.receiveShadow = true;
    this.tableGroup.add(bandMesh);

    // Deri kol dayama (rail)
    const railPts = stadium(FELT_A + 0.32 + RAIL_R * 0.9, FELT_B + 0.32 + RAIL_R * 0.9, 40).map((v) => new THREE.Vector3(v.x, 0.17, -v.y));
    const railCurve = new THREE.CatmullRomCurve3(railPts, true, 'centripetal');
    const leatherBump = noiseTexture(this.renderer, 128, 60);
    const railMat = new THREE.MeshPhysicalMaterial({ color: '#2a0f0c', roughness: 0.48, clearcoat: 0.55, clearcoatRoughness: 0.4, bumpMap: leatherBump, bumpScale: 0.6, sheen: 0.4, sheenColor: new THREE.Color('#5a2a20') });
    const rail = new THREE.Mesh(new THREE.TubeGeometry(railCurve, 320, RAIL_R, 24, true), railMat);
    rail.castShadow = true; rail.receiveShadow = true;
    this.tableGroup.add(rail);

    // Masa gövdesi ve ayak
    const body = new THREE.Mesh(
      new THREE.ExtrudeGeometry(new THREE.Shape(stadium(FELT_A + 0.6, FELT_B + 0.6)), { depth: 0.7, bevelEnabled: false, curveSegments: 6 }),
      new THREE.MeshStandardMaterial({ color: '#1a0d08', roughness: 0.6 }),
    );
    body.rotation.x = -Math.PI / 2; body.position.y = -0.78;
    this.tableGroup.add(body);
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.8, 2.5, 32), new THREE.MeshStandardMaterial({ color: '#120804', roughness: 0.5, metalness: 0.2 }));
    leg.position.y = -2; s.add(leg);

    this.disposables.push(felt, fnoise, feltGeo, feltMat, wood, woodMat, bandGeo, leatherBump, railMat, rail.geometry, body.geometry, body.material as THREE.Material, leg.geometry, leg.material as THREE.Material);
  }

  private buildCards() {
    const geo = cardGeometry();
    const { faces, back } = cardTextures(this.renderer);
    const backMat = new THREE.MeshStandardMaterial({ map: back, roughness: 0.5, side: THREE.FrontSide });
    this.disposables.push(geo, back, backMat, ...faces);
    const make = (frontMat: THREE.Material) => {
      const g = new THREE.Group();
      const f = new THREE.Mesh(geo, frontMat); f.position.z = 0.003; f.castShadow = true;
      const b = new THREE.Mesh(geo, backMat); b.rotation.y = Math.PI; b.position.z = -0.003; b.castShadow = true;
      g.add(f, b);
      this.scene.add(g);
      return { g, f };
    };
    for (let i = 0; i < 52; i++) {
      const mat = new THREE.MeshStandardMaterial({ map: faces[i], roughness: 0.42, emissive: new THREE.Color('#ffc94a'), emissiveIntensity: 0 });
      this.disposables.push(mat);
      const { g, f } = make(mat);
      f.userData.card = i;
      this.fronts.push(f);
      this.cards.push(new Body(g));
    }
    for (let i = 0; i < 52; i++) this.blinds.push(new Body(make(backMat).g));
  }

  private buildDealer() {
    const tex = dealerTexture(this.renderer);
    const geo = new THREE.CylinderGeometry(0.3, 0.3, 0.06, 40);
    const side = new THREE.MeshStandardMaterial({ color: '#efe9dc', roughness: 0.35 });
    const top = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.35 });
    const m = new THREE.Mesh(geo, [side, top, side]);
    m.castShadow = true;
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
      const side = new THREE.MeshStandardMaterial({ map: sideT, roughness: 0.4 });
      const top = new THREE.MeshStandardMaterial({ map: topT, roughness: 0.4 });
      this.chipMats.push({ side, top });
      this.disposables.push(sideT, topT, side, top);
    }
    this.disposables.push(this.chipGeo);
    for (let i = 0; i < 4; i++) { const g = new THREE.Group(); this.scene.add(g); this.chipGroups.push(g); }
  }

  /* ───────── koltuk çerçevesi ───────── */

  private seatD(rel: number) { return SEAT_D[(rel + (this.portrait ? 1 : 0)) % 4]; }
  /** Koltuk masanın uzun eksenin ucunda mı (merkezden uzak). */
  private far(rel: number) { return this.seatD(rel) > 4.5; }

  private seatPoint(rel: number, lx: number, ly: number, lz: number) {
    const y = YAW[rel];
    return new THREE.Vector3(lx * Math.cos(y) + lz * Math.sin(y), ly, -lx * Math.sin(y) + lz * Math.cos(y));
  }
  private quat(x: number, y: number, z: number) {
    return new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z, 'YXZ'));
  }
  private faceUp(yaw: number) { return this.quat(-Math.PI / 2, yaw, 0); }
  private faceDown(yaw: number) { return this.quat(Math.PI / 2, yaw, 0); }

  /** Kart destesi dağıtanın önünde. */
  private deckPose(dealerRel: number, k: number): Pose {
    return { p: this.seatPoint(dealerRel, -0.4, 0.02 + k * 0.0045, this.seatD(dealerRel) - 1.55), q: this.faceDown(YAW[dealerRel]), s: 1 };
  }
  private fanPose(rel: number, i: number, n: number): Pose {
    const mid = (n - 1) / 2;
    const side = this.far(rel);
    const spread = side ? 0.22 : 0.24;
    const lx = (i - mid) * spread;
    const lz = this.seatD(rel) - 0.25 + Math.abs(i - mid) * 0.012;
    const ly = (side ? 0.5 : 0.78) - Math.abs(i - mid) ** 2 * 0.0035;
    // Kartlar oyuncuya dönük, geriye yaslanmış yelpaze; bize sırtları görünür. Yandakiler bize
    // yandan bakmasın diye masaya daha yatık tutulur.
    const q = this.quat(side ? -1.08 : -0.42, YAW[rel], -(i - mid) * 0.06);
    return { p: this.seatPoint(rel, lx, ly, lz), q, s: 0.8 };
  }
  private trickPose(rel: number, order: number, card: number): Pose {
    const off = this.far(rel) ? 1.35 : 0.98;
    const p = this.seatPoint(rel, (hash(card) - 0.5) * 0.18, 0.012 + order * 0.006, off);
    return { p, q: this.faceUp((hash(card + 7) - 0.5) * 0.28), s: 1.22 };
  }
  private pilePose(rel: number, j: number, k: number, card: number): Pose {
    const lx = 1.55 + j * 0.36;
    const lz = this.seatD(rel) - 1.35;
    const p = this.seatPoint(rel, lx, 0.012 + k * 0.005, lz);
    const yaw = YAW[rel] + (j % 2 ? 0.12 : -0.08) + (hash(card) - 0.5) * 0.08;
    return { p, q: this.faceDown(yaw), s: 0.9 };
  }

  /** Kendi elim: kameraya bağlı, ekranın altında yelpaze. */
  private handPoses(hand: number[]): Pose[] {
    const cam = this.camera;
    cam.updateMatrixWorld();
    const dist = 5;
    const halfH = dist * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
    const halfW = halfH * cam.aspect;
    const n = hand.length;
    const scale = Math.min(0.5, (halfH * 2 * 0.25) / CH, (halfW * 2 * 0.9) / (CW * (1 + Math.max(0, n - 1) * 0.5)));
    const w = CW * scale;
    const spacing = n > 1 ? Math.min(w * 0.58, (halfW * 2 * 0.9 - w) / (n - 1)) : 0;
    const mid = (n - 1) / 2;
    const baseY = -halfH + CH * scale * 0.5 + halfH * 0.07;
    return hand.map((card, i) => {
      const d = i - mid;
      let y = baseY - d * d * 0.0028 * scale * 3;
      // Kartlar arası derinlik payı, kaldırılan kartın komşusunun arkasına kaymasını önleyecek kadar büyük.
      let z = -dist + i * 0.02;
      const legal = this.input?.myTurn && this.input.legal.has(card);
      if (legal) y += 0.07 * scale * 2;
      if (card === this.hovered && legal) { y += 0.22 * scale * 2; z += 0.15; }
      const local = new THREE.Vector3(d * spacing, y, z);
      const p = local.applyMatrix4(cam.matrixWorld);
      const lq = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.08, 0, -d * 0.022));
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
    this.input = input;
    this.layout();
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
    this.lastDeal = s.dealId;
    const dRel = rel(s.dealer);
    const touched = new Set<Body>();
    const deal = (seatRel: number, k: number): Anim | null => {
      if (!dealing) return null;
      // Dağıtan sağındaki oyuncudan başlar (saat yönünün tersi).
      const order = k * 4 + ((dRel - seatRel + 3) % 4);
      return { dur: 380, arc: 0.45, delay: 250 + order * 34, from: this.deckPose(dRel, 51 - order) };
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
      const r = rel(tr.winner);
      const j = perSeat[tr.winner]++;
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
      const p = this.seatPoint(dRel, -1.15, 0.04, this.seatD(dRel) - 1.25);
      this.retarget(this.dealerBtn, { p, q: new THREE.Quaternion(), s: 1 }, { dur: 600, arc: 0.3 }, now);
    } else this.hide(this.dealerBtn);

    this.layoutChips(s, rel);
  }

  /** Puan kadar fiş: her 10 puan bir fiş, en çok 4 sütun. */
  private layoutChips(s: BatakState, rel: (seat: number) => number) {
    for (let seat = 0; seat < 4; seat++) {
      const n = s.phase === 'lobby' || s.seats[seat]?.type === 'open' ? 0 : Math.min(48, Math.max(0, Math.round((s.score[seat] ?? 0) / 10)) + 4);
      const g = this.chipGroups[seat];
      const r = rel(seat);
      const base = this.seatPoint(r, -2.35, 0, this.seatD(r) - 1.25);
      g.position.copy(base);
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
    const mine = new Set(inp.state.hands[inp.my] ?? []);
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
    const cam = this.camera;
    cam.aspect = w / h;
    // Masanın tamamı (kol dayamalar dahil) görünecek kadar geri çekil.
    this.portrait = cam.aspect < 0.85;
    this.tableGroup.rotation.y = this.portrait ? Math.PI / 2 : 0;
    cam.fov = this.portrait ? 50 : 40;
    const tanV = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
    const tanH = tanV * cam.aspect;
    const dir = this.portrait ? new THREE.Vector3(0, 0.9, 0.44).normalize() : new THREE.Vector3(0, 0.74, 0.67).normalize();
    const dist = this.portrait ? Math.max(15, 5.6 / tanH + 1.5, 9.2 / tanV) : Math.max(14.6, 8.9 / tanH + 2.5);
    const look = new THREE.Vector3(0, 0, 0.75);
    cam.position.copy(look).addScaledVector(dir, dist);
    const fog = this.scene.fog as THREE.Fog;
    fog.near = dist + 2; fog.far = dist + 26;
    cam.lookAt(look);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
    this.layout();
    this.emitAnchors();
  }

  /** HTML isim kartlarının ekran konumları (rel sırasıyla). */
  private emitAnchors() {
    if (!this.cb.onLayout) return;
    const out: Anchor[] = [];
    for (let r = 0; r < 4; r++) {
      const v = this.seatPoint(r, 0, 0.3, this.seatD(r) + (this.far(r) ? 0.95 : 0.85)).project(this.camera);
      const pad = Math.min(110, this.width * 0.2);
      out.push({ x: Math.min(this.width - pad, Math.max(pad, ((v.x + 1) / 2) * this.width)), y: ((1 - v.y) / 2) * this.height });
    }
    this.cb.onLayout(out);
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
    // Oynanabilir kartlarım hafifçe parlar, oynanamayanlar kararır.
    if (inp) {
      const mine = inp.open ? new Set(inp.state.hands[inp.my] ?? []) : new Set<number>();
      const pulse = 0.08 + Math.sin(now / 260) * 0.04;
      this.fronts.forEach((f, i) => {
        const m = f.material as THREE.MeshStandardMaterial;
        const inHand = mine.has(i);
        const legal = inHand && inp.myTurn && inp.legal.has(i);
        const dim = inHand && inp.myTurn && !legal;
        m.color.setScalar(dim ? 0.3 : 1);
        m.emissiveIntensity = legal ? (i === this.hovered ? 0.2 : pulse) : 0;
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
    for (const sp of this.glows) {
      (sp.material as THREE.SpriteMaterial).opacity = 0.32 + Math.sin(now / 900 + (sp.userData.phase as number)) * 0.16;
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
    for (const d of this.disposables) d.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    el.remove();
  }
}
