import * as THREE from 'three';
import { cardTextures, feltTexture, logoTexture } from './textures';
import type { Rect } from './layout';

/** Poker ve batak sahnelerinin ortak parçaları: ışık, masa, kart geometrisi, kamera yerleşimi. */
export const CW = 0.95;
export const CH = 1.33;
const RAIL_R = 0.27;
/** Çuhanın kenarından kol dayamanın dışına. */
export const RAIL_OUT = 0.24 + RAIL_R * 1.9;

type Bin = { dispose: () => void }[];

export function stadium(a: number, b: number, segs = 48) {
  const L = a - b;
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i <= segs; i++) { const t = -Math.PI / 2 + (Math.PI * i) / segs; pts.push(new THREE.Vector2(L + b * Math.cos(t), b * Math.sin(t))); }
  for (let i = 0; i <= segs; i++) { const t = Math.PI / 2 + (Math.PI * i) / segs; pts.push(new THREE.Vector2(-L + b * Math.cos(t), b * Math.sin(t))); }
  return pts;
}

export function cardGeometry(grow = 0) {
  const s = new THREE.Shape();
  const w = CW + grow, h = CH + grow, r = 0.065 + grow / 2;
  s.moveTo(-w / 2 + r, -h / 2);
  s.lineTo(w / 2 - r, -h / 2); s.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + r);
  s.lineTo(w / 2, h / 2 - r); s.quadraticCurveTo(w / 2, h / 2, w / 2 - r, h / 2);
  s.lineTo(-w / 2 + r, h / 2); s.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - r);
  s.lineTo(-w / 2, -h / 2 + r); s.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + r, -h / 2);
  const g = new THREE.ShapeGeometry(s, 6);
  const pos = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < pos.count; i++) uv.setXY(i, (pos.getX(i) + w / 2) / w, (pos.getY(i) + h / 2) / h);
  uv.needsUpdate = true;
  return g;
}

export function makeRenderer(host: HTMLElement, className: string) {
  const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
  r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  r.outputColorSpace = THREE.SRGBColorSpace;
  // Renkler çizildiği gibi görünsün: ton eşleme kartları grileştirip çuhayı soldurur.
  r.toneMapping = THREE.NoToneMapping;
  r.shadowMap.enabled = true;
  r.shadowMap.type = THREE.PCFShadowMap;
  r.domElement.className = className;
  host.appendChild(r.domElement);
  return r;
}

/** Düz, eşit ışık: tek yumuşak gölge, renkli ışık ve parlama yok. */
export function addLights(scene: THREE.Scene) {
  scene.add(new THREE.HemisphereLight('#ffffff', '#8d8f96', 1.55));
  const key = new THREE.DirectionalLight('#fffaf2', 1.75);
  key.position.set(-3.5, 14, -2.5);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  const c = key.shadow.camera;
  c.left = -10; c.right = 10; c.top = 10; c.bottom = -10; c.near = 4; c.far = 24;
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.02;
  key.shadow.radius = 4;
  scene.add(key);
}

/** Kartlar ışıktan etkilenmez: her açıda bembeyaz ve okunaklı kalır. */
export function cardKit(renderer: THREE.WebGLRenderer, bin: Bin) {
  const geo = cardGeometry();
  const { faces, back } = cardTextures(renderer);
  const backMat = new THREE.MeshBasicMaterial({ map: back });
  bin.push(geo, back, backMat, ...faces);
  const make = (front: THREE.Material) => {
    const g = new THREE.Group();
    const f = new THREE.Mesh(geo, front); /* üst üste kartlar birbirinin içine girmesin */ f.position.z = 0.0008; f.castShadow = true;
    const b = new THREE.Mesh(geo, backMat); b.rotation.y = Math.PI; b.position.z = -0.0008; b.castShadow = true;
    g.add(f, b);
    return { g, f };
  };
  return { faces, backMat, make };
}

/** Kapalı bir hat boyunca ince boru: ışık şeridi ve altın fitil için. */
function trim(a: number, b: number, y: number, r: number, mat: THREE.Material, bin: Bin) {
  const pts = stadium(a, b, 40).map((v) => new THREE.Vector3(v.x, y, -v.y));
  const geo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true, 'centripetal'), 260, r, 8, true);
  bin.push(geo);
  return new THREE.Mesh(geo, mat);
}

/** Çuha, altın çıta, ışık şeridi ve deri kol dayama. */
export function buildTable(renderer: THREE.WebGLRenderer, a: number, b: number, felt: [string, string], line: number, rail: string, led = '#ffd87a') {
  const group = new THREE.Group();
  const bin: Bin = [];
  const tex = feltTexture(renderer, a * 2, b * 2, felt, line, led);
  const feltGeo = new THREE.ShapeGeometry(new THREE.Shape(stadium(a, b)), 6);
  const pos = feltGeo.attributes.position, uv = feltGeo.attributes.uv;
  for (let i = 0; i < pos.count; i++) uv.setXY(i, (pos.getX(i) + a) / (2 * a), (pos.getY(i) + b) / (2 * b));
  const feltMat = new THREE.MeshLambertMaterial({ map: tex });
  const top = new THREE.Mesh(feltGeo, feltMat);
  top.rotation.x = -Math.PI / 2; top.receiveShadow = true;

  const band = new THREE.Shape(stadium(a + 0.24, b + 0.24));
  band.holes.push(new THREE.Path(stadium(a, b).reverse()));
  const bandGeo = new THREE.ExtrudeGeometry(band, { depth: 0.07, bevelEnabled: false, curveSegments: 6 });
  const bandMat = new THREE.MeshLambertMaterial({ color: '#d59f3c', emissive: '#4a2c04' });
  const bandMesh = new THREE.Mesh(bandGeo, bandMat);
  bandMesh.rotation.x = -Math.PI / 2; bandMesh.receiveShadow = true;

  const pts = stadium(a + 0.24 + RAIL_R * 0.9, b + 0.24 + RAIL_R * 0.9, 40).map((v) => new THREE.Vector3(v.x, 0.1, -v.y));
  const railGeo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true, 'centripetal'), 320, RAIL_R, 24, true);
  const railMat = new THREE.MeshStandardMaterial({ color: rail, roughness: 0.42 });
  const railMesh = new THREE.Mesh(railGeo, railMat);
  railMesh.castShadow = true; railMesh.receiveShadow = true;

  // Çuhanın kenarında ışık şeridi, kol dayamanın dışında altın fitil. Parlama dokuda çizilidir; ek ışık kaynağı yok.
  const ledMat = new THREE.MeshBasicMaterial({ color: led });
  const goldMat = new THREE.MeshStandardMaterial({ color: '#e9b64e', roughness: 0.35, emissive: '#5a3704' });
  bin.push(ledMat, goldMat);
  group.add(
    top, bandMesh, railMesh,
    trim(a + 0.03, b + 0.03, 0.085, 0.035, ledMat, bin),
    trim(a + RAIL_OUT - 0.05, b + RAIL_OUT - 0.05, 0.1, 0.05, goldMat, bin),
  );
  bin.push(tex, feltGeo, feltMat, bandGeo, bandMat, railGeo, railMat);
  return { group, dispose: () => { for (const d of bin) d.dispose(); } };
}

/** Çuhaya baskılı, silik logo. Masadan ayrıdır; dikey düzende de düz okunur. */
export function buildLogo(renderer: THREE.WebGLRenderer, text: string, width: number, bin: Bin) {
  const tex = logoTexture(renderer, text);
  const geo = new THREE.PlaneGeometry(width, width / 8);
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.2, depthWrite: false });
  const m = new THREE.Mesh(geo, mat);
  m.rotation.x = -Math.PI / 2; m.position.y = 0.004;
  bin.push(tex, geo, mat);
  return m;
}

/** Masanın dış hattı; kamera bunu ekrandaki alana sığdırır. */
export function outline(a: number, b: number, turned: boolean) {
  return stadium(a + RAIL_OUT, b + RAIL_OUT, 12).map((v) => (turned ? new THREE.Vector3(v.y, 0.3, v.x) : new THREE.Vector3(v.x, 0.3, v.y)));
}

/**
 * Kurpiyerin durduğu köşe: masanın arka kavisi. Yatayda solda, dikeyde (üst solda bilgi şeridi olduğu için) sağda.
 * `out` çuhanın kenarından dışarı doğru uzaklıktır.
 */
export function croupierSpot(a: number, b: number, turned: boolean, out: number) {
  const t = (turned ? 52 : 36) * (Math.PI / 180);
  const r = b + out;
  return turned
    ? new THREE.Vector3(r * Math.cos(t), 0, -(a - b) - r * Math.sin(t))
    : new THREE.Vector3(-(a - b) - r * Math.cos(t), 0, -r * Math.sin(t));
}

/** Verilen noktalar tam olarak `rect` içine sığacak uzaklığı bulur, sonra görüntüyü o alana kaydırır. */
export function fitCamera(cam: THREE.PerspectiveCamera, dir: THREE.Vector3, pts: THREE.Vector3[], rect: Rect, W: number, H: number) {
  cam.aspect = W / H;
  cam.clearViewOffset();
  const v = new THREE.Vector3();
  const box = (dist: number) => {
    cam.position.copy(dir).multiplyScalar(dist);
    cam.lookAt(0, 0, 0);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const p of pts) {
      v.copy(p).project(cam);
      const x = ((v.x + 1) / 2) * W, y = ((1 - v.y) / 2) * H;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
    return { x0, x1, y0, y1 };
  };
  let lo = 9, hi = 160;
  for (let i = 0; i < 26; i++) {
    const mid = (lo + hi) / 2;
    const b = box(mid);
    if (b.x1 - b.x0 <= rect.w && b.y1 - b.y0 <= rect.h) hi = mid; else lo = mid;
  }
  const b = box(hi);
  const ox = (b.x0 + b.x1) / 2 - (rect.x + rect.w / 2);
  const oy = (b.y0 + b.y1) / 2 - (rect.y + rect.h / 2);
  cam.setViewOffset(W, H, ox, oy, W, H);
  cam.updateProjectionMatrix();
  return { ox, oy };
}

/** Ekrandaki bir pikselin, kameradan `dist` uzaktaki yerel konumu ve piksel başına dünya birimi. */
export function screenPoint(cam: THREE.PerspectiveCamera, off: { ox: number; oy: number }, W: number, H: number, sx: number, sy: number, dist: number) {
  const unit = (2 * dist * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2))) / H;
  return { x: (sx + off.ox - W / 2) * unit, y: (H / 2 - sy - off.oy) * unit, unit };
}
