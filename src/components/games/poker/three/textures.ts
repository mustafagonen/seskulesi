import * as THREE from 'three';

export {
  cardTextures, carpetTexture, chipTexture, chipTopTexture, dealerTexture, drawFace, glowTexture, noiseTexture, woodTexture,
} from '@/components/games/batak/three/textures';

const FONT = '"Georgia", "Times New Roman", serif';

function toTexture(c: HTMLCanvasElement, renderer: THREE.WebGLRenderer) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  t.needsUpdate = true;
  return t;
}

/** Poker çuhası: derin zümrüt, altın bahis çizgisi, ortada logo. */
export function pokerFeltTexture(renderer: THREE.WebGLRenderer, w: number, h: number) {
  const S = 2048;
  const c = document.createElement('canvas');
  c.width = S; c.height = Math.round((S * h) / w);
  const g = c.getContext('2d') as CanvasRenderingContext2D;
  const H = c.height;
  const grd = g.createRadialGradient(S / 2, H / 2, 40, S / 2, H / 2, S * 0.6);
  grd.addColorStop(0, '#1b6e52'); grd.addColorStop(0.55, '#11523c'); grd.addColorStop(1, '#082e22');
  g.fillStyle = grd; g.fillRect(0, 0, S, H);
  const img = g.getImageData(0, 0, S, H);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (Math.random() - 0.5) * 15;
    img.data[i] += n * 0.5; img.data[i + 1] += n; img.data[i + 2] += n * 0.7;
  }
  g.putImageData(img, 0, 0);
  const stadium = (k: number) => {
    const rx = S / 2 - k, ry = H / 2 - k;
    const r = ry;
    g.beginPath();
    g.moveTo(S / 2 - (rx - r), H / 2 - ry);
    g.lineTo(S / 2 + (rx - r), H / 2 - ry);
    g.arc(S / 2 + (rx - r), H / 2, r, -Math.PI / 2, Math.PI / 2);
    g.lineTo(S / 2 - (rx - r), H / 2 + ry);
    g.arc(S / 2 - (rx - r), H / 2, r, Math.PI / 2, (3 * Math.PI) / 2);
    g.closePath();
  };
  // Bahis çizgisi
  g.strokeStyle = 'rgba(243,201,105,.5)'; g.lineWidth = 5;
  stadium(S * 0.15); g.stroke();
  g.strokeStyle = 'rgba(243,201,105,.22)'; g.lineWidth = 2;
  stadium(S * 0.15 + 18); g.stroke();
  // Logo: board'un üstünde ve altında kalır
  g.save();
  g.translate(S / 2, H / 2);
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = 'rgba(243,201,105,.20)';
  g.font = `bold ${Math.round(S * 0.042)}px ${FONT}`;
  g.fillText('K U L E   P O K E R', 0, H * 0.25);
  g.font = `italic ${Math.round(S * 0.022)}px ${FONT}`;
  g.fillStyle = 'rgba(243,201,105,.26)';
  g.fillText("Texas Hold'em · No Limit", 0, H * 0.25 + S * 0.034);
  g.font = `${Math.round(S * 0.024)}px ${FONT}`;
  g.fillStyle = 'rgba(243,201,105,.18)';
  g.fillText('♠   ♥   ♣   ♦', 0, -H * 0.26);
  g.restore();
  return toTexture(c, renderer);
}
