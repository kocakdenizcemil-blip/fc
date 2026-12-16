import * as THREE from 'three';

// Deterministic, inexpensive noise keeps the pitch detail the same every load.
function randomGenerator(seed = 75319) {
  let value = seed >>> 0;
  return () => {
    value = (Math.imul(1664525, value) + 1013904223) >>> 0;
    return value / 4294967296;
  };
}

export function makePitchTexture(maxAnisotropy = 1) {
  const width = 2048;
  const height = Math.round(width * 105 / 68);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  const px = width / 68;
  const x = (metres) => (metres + 34) * px;
  const y = (metres) => (metres + 52.5) * px;

  ctx.fillStyle = '#24623a';
  ctx.fillRect(0, 0, width, height);
  const stripeCount = 14;
  for (let i = 0; i < stripeCount; i += 1) {
    const sy = i * height / stripeCount;
    ctx.fillStyle = i % 2 === 0 ? '#327a43' : '#296b3a';
    ctx.fillRect(0, sy, width, height / stripeCount + 1);
    const shine = ctx.createLinearGradient(0, sy, 0, sy + height / stripeCount);
    shine.addColorStop(0, 'rgba(164,204,131,.045)');
    shine.addColorStop(.5, 'rgba(20,50,19,0)');
    shine.addColorStop(1, 'rgba(9,40,18,.06)');
    ctx.fillStyle = shine;
    ctx.fillRect(0, sy, width, height / stripeCount + 1);
  }

  const random = randomGenerator();
  for (let i = 0; i < 78000; i += 1) {
    const isLight = random() > 0.46;
    const opacity = (0.025 + random() * 0.07).toFixed(3);
    ctx.fillStyle = isLight ? `rgba(191,215,133,${opacity})` : `rgba(3,38,16,${opacity})`;
    const sx = random() * width;
    const sy = random() * height;
    ctx.fillRect(sx, sy, 1 + random() * 2.1, 2 + random() * 9);
  }

  // Standard 105 x 68 metre pitch markings.
  ctx.strokeStyle = 'rgba(246,250,230,.88)';
  ctx.fillStyle = 'rgba(246,250,230,.88)';
  ctx.lineWidth = Math.max(3, 0.115 * px);
  ctx.lineJoin = 'round';
  ctx.strokeRect(x(-34) + ctx.lineWidth / 2, y(-52.5) + ctx.lineWidth / 2, 68 * px - ctx.lineWidth, 105 * px - ctx.lineWidth);
  ctx.beginPath();
  ctx.moveTo(x(-34), y(0));
  ctx.lineTo(x(34), y(0));
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(x(0), y(0), 9.15 * px, 0, Math.PI * 2);
  ctx.stroke();
  const spot = (sx, sy) => {
    ctx.beginPath();
    ctx.arc(x(sx), y(sy), .12 * px, 0, Math.PI * 2);
    ctx.fill();
  };
  spot(0, 0);
  spot(0, -41.5);
  spot(0, 41.5);

  // Penalty and goal areas.
  for (const side of [-1, 1]) {
    const end = side * 52.5;
    const boxInner = side * 36;
    const goalInner = side * 47;
    const line = (points) => {
      ctx.beginPath();
      points.forEach(([sx, sy], i) => i ? ctx.lineTo(x(sx), y(sy)) : ctx.moveTo(x(sx), y(sy)));
      ctx.stroke();
    };
    line([[-20.16, end], [-20.16, boxInner], [20.16, boxInner], [20.16, end]]);
    line([[-9.16, end], [-9.16, goalInner], [9.16, goalInner], [9.16, end]]);
    // Part of the penalty circle that lies outside the area.
    const angle = Math.asin(5.5 / 9.15);
    ctx.beginPath();
    if (side < 0) ctx.arc(x(0), y(-41.5), 9.15 * px, angle, Math.PI - angle);
    else ctx.arc(x(0), y(41.5), 9.15 * px, Math.PI + angle, Math.PI * 2 - angle);
    ctx.stroke();
    for (const sideX of [-1, 1]) {
      ctx.beginPath();
      const start = side < 0 ? (sideX < 0 ? 0 : Math.PI / 2) : (sideX < 0 ? Math.PI * 1.5 : Math.PI);
      ctx.arc(x(sideX * 34), y(end), 1 * px, start, start + Math.PI / 2);
      ctx.stroke();
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = Math.min(maxAnisotropy, 8);
  texture.needsUpdate = true;
  return texture;
}

export function makeBallTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#e9eee7';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  // Abstract, original panels, rather than a branded football texture.
  const polygon = (cx, cy, radius, rotation, color) => {
    ctx.beginPath();
    for (let i = 0; i < 5; i += 1) {
      const a = rotation + i * Math.PI * 2 / 5;
      const pointX = cx + Math.cos(a) * radius;
      const pointY = cy + Math.sin(a) * radius;
      if (i === 0) ctx.moveTo(pointX, pointY); else ctx.lineTo(pointX, pointY);
    }
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
    ctx.strokeStyle = '#9eaaa3';
    ctx.lineWidth = 3;
    ctx.stroke();
  };
  for (let row = 0; row < 3; row += 1) {
    for (let col = -1; col < 5; col += 1) {
      const cx = col * 256 + (row % 2) * 128 + 128;
      const cy = row * 185 + 70;
      polygon(cx, cy, 51, Math.PI / 10, '#142d34');
      ctx.strokeStyle = 'rgba(41,68,64,.28)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx + 48, cy);
      ctx.lineTo(cx + 128, cy + 90);
      ctx.lineTo(cx + 208, cy);
      ctx.stroke();
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export function makeBackNumberTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, 256, 256);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#17352c';
  ctx.font = 'bold 27px sans-serif';
  ctx.letterSpacing = '4px';
  ctx.fillText('SAHA', 128, 64);
  ctx.font = 'bold 145px sans-serif';
  ctx.fillText('10', 128, 196);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export function makeAdvertisingTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 2048;
  canvas.height = 96;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#071a17';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#c8f431';
  ctx.fillRect(0, 0, canvas.width, 5);
  ctx.fillStyle = '#c0ed40';
  ctx.font = '800 33px sans-serif';
  ctx.textBaseline = 'middle';
  for (let i = 0; i < 4; i += 1) {
    const offset = i * 512 + 28;
    ctx.fillStyle = '#bcf229';
    ctx.fillText('//', offset, 53);
    ctx.fillStyle = '#e9f5e8';
    ctx.fillText(i % 2 === 0 ? 'SAHA  /  FOOTBALL LAB' : 'THE GAME STARTS HERE', offset + 52, 53);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export function makeGlowTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const gradient = ctx.createRadialGradient(64, 64, 2, 64, 64, 64);
  gradient.addColorStop(0, 'rgba(246,255,248,.68)');
  gradient.addColorStop(.15, 'rgba(188,226,222,.25)');
  gradient.addColorStop(.6, 'rgba(102,161,161,.035)');
  gradient.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(canvas);
}
