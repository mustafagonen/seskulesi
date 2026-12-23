import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { PokerState } from '@/lib/games/poker/types';
import {
  cardTextures, carpetTexture, chipTexture, chipTopTexture, dealerTexture, glowTexture, noiseTexture, pokerFeltTexture, woodTexture,
} from './textures';

/**
 * Poker masasının three.js sahnesi. React'ten bağımsızdır: `update()` ile durumu alır, kartları ve fişleri
 * hedeflerine uçurur. Bahisler yığından masaya, tur sonunda ortadaki pota, el sonunda kazananın önüne kayar.
 *
 * Dünya: masa merkezi orijinde, çuha y = 0. Ekrandaki oyuncu (rel 0) +z tarafında. Koltuklar elips üzerinde
 * saat yönünde dizilir: rel 1 sol altta, karşı koltuk üstte. Her koltuğun yerel ekseninde +z oyuncuya doğrudur.
 */

const CW = 0.95;
const CH = 1.33;
const FELT_A = 6.9;
const FELT_B = 3.75;
const RAIL_R = 0.42;
const CHIP_R = 0.2;
const CHIP_H = 0.058;
const DENOMS: [number, string, string][] = [
  [5000, '#e0567a', '5K'], [1000, '#d9a521', '1K'], [500, '#6b2fa3', '500'], [100, '#141414', '100'],
  [25, '#1f8a4c', '25'], [5, '#b3121f', '5'], [1, '#ece6d8', '1'],
];

export interface SceneInput {
  state: PokerState;
  /** Ekranın altındaki koltuk. */
  my: number;
  /** Oturuyor ve kartları biliniyor. */
  seated: boolean;
  /** Bahis paneli kartlarımın üstüne geliyorsa kartlar bu kadar piksel yukarı kalkar. */
  lift?: number;
}

export interface Anchor { x: number; y: number }
export interface Anchors { plates: Anchor[]; bets: Anchor[]; pot: Anchor; board: Anchor }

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
  private camera = new THREE.PerspectiveCamera(40, 1, 0.1, 200);
  private faces: Body[] = [];
  private fronts: THREE.Mesh[] = [];
  private blinds: Body[] = [];
  private burns: Body[] = [];
  private dealerBtn: Body;
  private deck = new THREE.Group();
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
  private glows: THREE.Sprite[] = [];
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
  private tableGroup = new THREE.Group();

  constructor(private host: HTMLElement, private cb: { onLayout?: (a: Anchors) => void }) {
    const r = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.1;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    r.domElement.className = 'pk-canvas';
    host.appendChild(r.domElement);
    this.renderer = r;

    const pmrem = new THREE.PMREMGenerator(r);
    const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environment = env;
    this.scene.environmentIntensity = 0.34;
    this.disposables.push(env, pmrem);

    this.scene.background = new THREE.Color('#05060a');
    this.scene.fog = new THREE.Fog('#05060a', 18, 48);

    this.buildRoom();
    this.buildTable();
    this.buildCards();
    this.dealerBtn = this.buildDealer();
    this.buildChips();
    this.resize();
    this.start();
  }

  /* ───────── kurulum ───────── */

  private buildRoom() {
    const s = this.scene;
    s.add(new THREE.HemisphereLight('#ffe6c4', '#0a0812', 0.5));
    const spot = new THREE.SpotLight('#fff0d6', 470, 42, 0.66, 0.5, 1.6);
    spot.position.set(0, 13.5, 0.4);
    spot.target.position.set(0, 0, 0.2);
    spot.castShadow = true;
    spot.shadow.mapSize.set(2048, 2048);
    spot.shadow.bias = -0.0004;
    spot.shadow.normalBias = 0.02;
    spot.shadow.radius = 5;
    spot.shadow.camera.near = 6; spot.shadow.camera.far = 20;
    s.add(spot, spot.target);
    const warm = new THREE.PointLight('#ff5a7a', 28, 30, 1.6); warm.position.set(-12, 3, -9); s.add(warm);
    const cool = new THREE.PointLight('#5a6dff', 26, 30, 1.6); cool.position.set(12, 3, -8); s.add(cool);
    const front = new THREE.PointLight('#ffd7a0', 13, 20, 1.6); front.position.set(0, 5, 10); s.add(front);

    const carpet = carpetTexture(this.renderer);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(120, 120), new THREE.MeshStandardMaterial({ map: carpet, color: '#3a3446', roughness: 1 }));
    floor.rotation.x = -Math.PI / 2; floor.position.y = -3.2; floor.receiveShadow = true;
    s.add(floor);
    this.disposables.push(carpet, floor.geometry, floor.material as THREE.Material);

    const glow = glowTexture(this.renderer);
    this.disposables.push(glow);
    const colors = ['#ffcc66', '#ff4d7a', '#5f8bff', '#c77dff', '#ffd98a', '#4de1c1', '#ff8a3d'];
    for (let i = 0; i < 52; i++) {
      const m = new THREE.SpriteMaterial({ map: glow, color: colors[i % colors.length], transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
      const sp = new THREE.Sprite(m);
      const ang = -Math.PI * 0.95 + hash(i + 40) * Math.PI * 0.9;
      const rad = 25 + hash(i + 19) * 14;
      sp.position.set(Math.cos(ang) * rad, 0.5 + hash(i + 7) * 10, Math.sin(ang) * rad * 0.8 - 6);
      const sc = 1.3 + hash(i + 3) * 3.8;
      sp.scale.set(sc, sc, 1);
      sp.userData.phase = hash(i + 2) * 6.28;
      s.add(sp);
      this.glows.push(sp);
      this.disposables.push(m);
    }
  }

  private buildTable() {
    this.scene.add(this.tableGroup);
    const felt = pokerFeltTexture(this.renderer, FELT_A * 2, FELT_B * 2);
    const fnoise = noiseTexture(this.renderer, 256, 30);
    const feltGeo = new THREE.ShapeGeometry(new THREE.Shape(stadium(FELT_A, FELT_B)), 6);
    const pos = feltGeo.attributes.position, uv = feltGeo.attributes.uv;
    for (let i = 0; i < pos.count; i++) uv.setXY(i, (pos.getX(i) + FELT_A) / (2 * FELT_A), (pos.getY(i) + FELT_B) / (2 * FELT_B));
    const feltMat = new THREE.MeshStandardMaterial({ map: felt, roughness: 0.92, roughnessMap: fnoise, bumpMap: fnoise, bumpScale: 0.4 });
    const top = new THREE.Mesh(feltGeo, feltMat);
    top.rotation.x = -Math.PI / 2; top.receiveShadow = true;
    this.tableGroup.add(top);

    const wood = woodTexture(this.renderer);
    const woodMat = new THREE.MeshPhysicalMaterial({ map: wood, color: '#8a4a26', roughness: 0.3, clearcoat: 0.9, clearcoatRoughness: 0.12 });
    const band = new THREE.Shape(stadium(FELT_A + 0.32, FELT_B + 0.32));
    band.holes.push(new THREE.Path(stadium(FELT_A, FELT_B).reverse()));
    const bandGeo = new THREE.ExtrudeGeometry(band, { depth: 0.08, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 2, curveSegments: 6 });
    const bandMesh = new THREE.Mesh(bandGeo, woodMat);
    bandMesh.rotation.x = -Math.PI / 2; bandMesh.position.y = -0.02; bandMesh.receiveShadow = true;
    this.tableGroup.add(bandMesh);

    // Siyah deri kol dayama
    const railPts = stadium(FELT_A + 0.32 + RAIL_R * 0.9, FELT_B + 0.32 + RAIL_R * 0.9, 40).map((v) => new THREE.Vector3(v.x, 0.17, -v.y));
    const railCurve = new THREE.CatmullRomCurve3(railPts, true, 'centripetal');
    const leatherBump = noiseTexture(this.renderer, 128, 60);
    const railMat = new THREE.MeshPhysicalMaterial({ color: '#141014', roughness: 0.45, clearcoat: 0.6, clearcoatRoughness: 0.35, bumpMap: leatherBump, bumpScale: 0.6, sheen: 0.5, sheenColor: new THREE.Color('#3a2a3a') });
    const rail = new THREE.Mesh(new THREE.TubeGeometry(railCurve, 320, RAIL_R, 24, true), railMat);
    rail.castShadow = true; rail.receiveShadow = true;
    this.tableGroup.add(rail);

    const body = new THREE.Mesh(
      new THREE.ExtrudeGeometry(new THREE.Shape(stadium(FELT_A + 0.6, FELT_B + 0.6)), { depth: 0.7, bevelEnabled: false, curveSegments: 6 }),
      new THREE.MeshStandardMaterial({ color: '#120b0a', roughness: 0.6 }),
    );
    body.rotation.x = -Math.PI / 2; body.position.y = -0.78;
    this.tableGroup.add(body);
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.9, 2.5, 32), new THREE.MeshStandardMaterial({ color: '#0e0806', roughness: 0.5, metalness: 0.25 }));
    leg.position.y = -2; this.scene.add(leg);
    this.disposables.push(felt, fnoise, feltGeo, feltMat, wood, woodMat, bandGeo, leatherBump, railMat, rail.geometry, body.geometry, body.material as THREE.Material, leg.geometry, leg.material as THREE.Material);
  }

  private buildCards() {
    const geo = cardGeometry();
    const { faces, back } = cardTextures(this.renderer);
    const backMat = new THREE.MeshStandardMaterial({ map: back, roughness: 0.5 });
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
      this.fronts.push(f);
      this.faces.push(new Body(g));
    }
    for (let i = 0; i < 12; i++) this.blinds.push(new Body(make(backMat).g));
    for (let i = 0; i < 3; i++) this.burns.push(new Body(make(backMat).g));
    // Deste: üst üste kapalı kartlar
    const edge = new THREE.MeshStandardMaterial({ color: '#efe8d8', roughness: 0.7 });
    const box = new THREE.Mesh(new THREE.BoxGeometry(CW * 0.98, 0.16, CH * 0.98), [edge, edge, backMat, edge, edge, edge]);
    box.position.y = 0.08; box.castShadow = true; box.receiveShadow = true;
    this.deck.add(box);
    this.scene.add(this.deck);
    this.disposables.push(edge, box.geometry);
  }

  private buildDealer() {
    const tex = dealerTexture(this.renderer);
    const geo = new THREE.CylinderGeometry(0.3, 0.3, 0.07, 40);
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
    for (const [, color, label] of DENOMS) {
      const sideT = chipTexture(this.renderer, color);
      const topT = chipTopTexture(this.renderer, color, label);
      const side = new THREE.MeshStandardMaterial({ map: sideT, roughness: 0.38, metalness: 0.05 });
      const top = new THREE.MeshStandardMaterial({ map: topT, roughness: 0.38, metalness: 0.05 });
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

  private axes(): [number, number] { return this.portrait ? [FELT_B, FELT_A] : [FELT_A, FELT_B]; }

  /** Koltuğun masa kenarındaki noktası ve yüzü (yaw). */
  private seatFrame(r: number, n: number) {
    const phi = (2 * Math.PI * r) / n;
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

  private spot(name: 'deck' | 'pot' | 'muck' | 'burn') {
    const P = this.portrait;
    switch (name) {
      case 'deck': return P ? new THREE.Vector3(-2.05, 0, -1.7) : new THREE.Vector3(-3.6, 0, -1.0);
      case 'burn': return P ? new THREE.Vector3(-0.95, 0, -1.75) : new THREE.Vector3(-3.6, 0, 0.55);
      case 'muck': return P ? new THREE.Vector3(2.05, 0, -1.7) : new THREE.Vector3(3.6, 0, -1.0);
      case 'pot': return P ? new THREE.Vector3(0, 0, 1.55) : new THREE.Vector3(0, 0, -1.25);
    }
  }
  private deckPose(k = 0): Pose {
    const p = this.spot('deck').add(new THREE.Vector3(0, 0.17 + k * 0.004, 0));
    return { p, q: this.faceDown(0), s: 1 };
  }
  private boardPose(i: number): Pose {
    return { p: new THREE.Vector3((i - 2) * 1.08, 0.012, 0.15), q: this.faceUp(0), s: 1 };
  }
  private burnPose(i: number): Pose {
    const p = this.spot('burn').add(new THREE.Vector3(i * 0.14, 0.012 + i * 0.004, i * 0.05));
    return { p, q: this.faceDown(0.3 + i * 0.12), s: 0.8 };
  }
  private muckPose(seat: number, k: number): Pose {
    const p = this.spot('muck').add(new THREE.Vector3((hash(seat * 5 + k) - 0.5) * 0.5, 0.012 + hash(seat + k * 9) * 0.03, (hash(seat * 3 + k) - 0.5) * 0.4));
    return { p, q: this.faceDown(hash(seat * 11 + k) * 6.28), s: 0.8 };
  }
  private holePose(r: number, n: number, k: number, open: boolean): Pose {
    const f = this.seatFrame(r, n);
    if (open) {
      // Açılan kartlar bize dönük, biraz büyük ve merkeze yakın.
      const p = this.seatPoint(r, n, (k - 0.5) * 0.62, 0.02 + k * 0.006, -1.25);
      return { p, q: this.faceUp((k - 0.5) * -0.12), s: 0.98 };
    }
    const p = this.seatPoint(r, n, (k - 0.5) * 0.42, 0.012 + k * 0.006, -1.0);
    return { p, q: this.faceDown(f.yaw + (k - 0.5) * 0.18), s: 0.82 };
  }
  private stackPos(r: number, n: number) { return this.seatPoint(r, n, 1.25, 0, -0.85); }
  private betPos(r: number, n: number) { return this.seatPoint(r, n, 0, 0, -1.85); }

  /** Kendi kartlarım: kameraya bağlı, ekranın altında. */
  private myPoses(open: boolean): Pose[] {
    const cam = this.camera;
    cam.updateMatrixWorld();
    const dist = 5;
    const halfH = dist * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
    const halfW = halfH * cam.aspect;
    const scale = Math.min(0.6, (halfH * 2 * 0.2) / CH, (halfW * 2 * 0.26) / (CW * 1.7));
    const w = CW * scale;
    const lift = ((this.input?.lift ?? 0) / this.height) * halfH * 2;
    const baseY = -halfH + CH * scale * 0.5 + halfH * 0.035 + lift;
    return [0, 1].map((k) => {
      const d = k - 0.5;
      const local = new THREE.Vector3(d * w * 0.78, baseY - Math.abs(d) * 0.02 * scale, -dist + k * 0.02);
      const p = local.applyMatrix4(cam.matrixWorld);
      const lq = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.1, open ? 0 : Math.PI, -d * 0.2));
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
    const lifted = (c: number, pose: Pose): Pose => (this.winCards.has(c) ? { p: pose.p.clone().add(new THREE.Vector3(0, 0.08, 0.12)), q: pose.q, s: pose.s * 1.08 } : pose);
    const touched = new Set<Body>();
    if (fresh) { for (const b of [...this.faces, ...this.blinds, ...this.burns]) this.hide(b); }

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

    // Yanan kartlar ve board
    const newBoard = p && !fresh ? s.board.length - p.board.length : 0;
    for (let i = 0; i < 3; i++) {
      const b = this.burns[i];
      if (i < s.burned) {
        this.retarget(b, this.burnPose(i), newBoard > 0 && !b.shown ? { dur: 300, arc: 0.2, from: this.deckPose(6) } : { dur: 250 }, now);
        touched.add(b);
      }
    }
    s.board.forEach((c, i) => {
      const b = this.faces[c];
      const to = lifted(c, this.boardPose(i));
      if (!b.shown && newBoard > 0) {
        const k = i - (s.board.length - newBoard);
        this.retarget(b, to, { dur: 620, arc: 0.75, delay: 260 + k * 200, from: this.deckPose(5) }, now);
      } else this.retarget(b, to, { dur: 280 }, now);
      touched.add(b);
    });

    for (const b of [...this.faces, ...this.blinds, ...this.burns]) if (!touched.has(b) && !b.hideAt) this.hide(b);

    // Deste ve düğme
    const live = s.phase !== 'lobby' && s.phase !== 'finished';
    this.deck.visible = live;
    this.deck.position.copy(this.spot('deck'));
    if (live) {
      const r = rel(s.button);
      this.retarget(this.dealerBtn, { p: this.seatPoint(r, n, -1.05, 0.035, -1.4), q: new THREE.Quaternion(), s: 1 }, { dur: 700, arc: 0.35 }, now);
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
    const cam = this.camera;
    cam.aspect = w / h;
    this.portrait = cam.aspect < 0.85;
    this.tableGroup.rotation.y = this.portrait ? Math.PI / 2 : 0;
    cam.fov = this.portrait ? 50 : 40;
    const tanV = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
    const tanH = tanV * cam.aspect;
    const dir = this.portrait ? new THREE.Vector3(0, 0.9, 0.44).normalize() : new THREE.Vector3(0, 0.76, 0.65).normalize();
    const dist = this.portrait ? Math.max(15, 5.4 / tanH + 1.5, 10 / tanV) : Math.max(12.5, (FELT_A + 0.9) / tanH + 1.2, 6.6 / tanV);
    const look = new THREE.Vector3(0, 0, this.portrait ? 0.9 : 0.7);
    cam.position.copy(look).addScaledVector(dir, dist);
    const fog = this.scene.fog as THREE.Fog;
    fog.near = dist + 2; fog.far = dist + 26;
    cam.lookAt(look);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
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
    const pad = Math.min(96, this.width * 0.17);
    for (let r = 0; r < n; r++) {
      const a = this.project(this.seatPoint(r, n, 0, 0.3, 0.95));
      plates.push({ x: Math.min(this.width - pad, Math.max(pad, a.x)), y: Math.min(this.height - 40, Math.max(70, a.y)) });
      bets.push(this.project(this.betPos(r, n).add(new THREE.Vector3(0, 0.05, 0))));
    }
    // Pot etiketi fişlerin solunda durur; karşıdaki açılan kartları örtmez.
    const potV = this.spot('pot');
    potV.x -= 0.85;
    this.cb.onLayout({ plates, bets, pot: this.project(potV), board: this.project(new THREE.Vector3(0, 0, 0.15)) });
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
    for (const b of [...this.faces, ...this.blinds, ...this.burns]) {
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
    // Kazanan beşli altın parlar, diğer açık kartlar biraz kararır.
    const showdown = this.winCards.size > 0;
    const pulse = 0.22 + Math.sin(now / 240) * 0.1;
    this.fronts.forEach((f, i) => {
      const m = f.material as THREE.MeshStandardMaterial;
      const win = this.winCards.has(i);
      m.emissiveIntensity = win ? pulse : 0;
      m.color.setScalar(showdown && !win ? 0.55 : 1);
    });
    for (const sp of this.glows) (sp.material as THREE.SpriteMaterial).opacity = 0.3 + Math.sin(now / 900 + (sp.userData.phase as number)) * 0.16;
    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    this.disposed = true;
    this.stop();
    for (const d of this.disposables) d.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }
}
