import * as THREE from 'three';
import { BALL_RADIUS, GOAL_Z, GOAL_HALF_WIDTH, POST_RADIUS } from './dimensions.js';

export const SHOT_TYPES = new Set([
  'shot', 'finesse', 'trivela', 'chip', 'low', 'knuckle',
  'dipping', 'rising', 'blitz', 'volley', 'half_volley', 'bicycle',
  'header', 'diving_header', 'free_curve', 'panenka',
]);

export const SHOT_LABELS = {
  shot: 'ŞUT!', finesse: 'PLASE · İÇ AYAK', trivela: 'TRİVELA · DIŞ AYAK', chip: 'AŞIRTMA!', panenka: 'PANENKA!',
  low: 'YERDEN SERT ŞUT!', knuckle: 'KNUCKLE SHOT!', dipping: 'DALAN ŞUT!',
  rising: 'YÜKSELEN ŞUT!', blitz: 'BLITZ CURL!', volley: 'VOLE!',
  half_volley: 'YARIM VOLE!', bicycle: 'RÖVEŞATA / MAKAS!', header: 'KAFA!',
  diving_header: 'UÇARAK KAFA!', free_curve: 'FALSOLU FRİKİK!',
  pass: 'PAS', driven_pass: 'SERT PAS!', through: 'ARA PAS', lob_pass: 'HAVADAN PAS', lob_through: 'HAVADAN ARA PAS', cross: 'ORTA', corner_cross: 'KORNER ORTASI',
  practice_cross: 'ORTA', short_pass: 'KISA PAS',
};

export const GROUND_PASS_DECELERATION = 5;
export const GROUND_PASS_TYPES = new Set(['pass', 'short_pass', 'driven_pass', 'through']);

export const SHOT_PROFILE = {
  chip: { goalHeight: 1.45 },
  dipping: { goalHeight: 1.05 },
  rising: { goalHeight: 1.85 },
  blitz: { goalHeight: 2.12 },
  panenka: { goalHeight: 1.38 },
};

export function chooseFinesseFoot(positionX, targetX, goalEnd) {
  return (positionX - targetX) * -goalEnd >= 0 ? 'inside' : 'outside';
}

export function shotAim(position, intended, goalEnd = null) {
  const end = goalEnd || (Math.abs(position.z) < 1 && Math.abs(intended?.z || 0) > .2
    ? Math.sign(intended.z) : position.z >= 0 ? 1 : -1);
  const goalZ = end * -GOAL_Z;
  const dz = goalZ - position.z;
  const approach = Math.abs(dz) / Math.max(1, Math.hypot(position.x, dz));
  let targetX = THREE.MathUtils.clamp(intended?.x || 0, -1, 1) * (GOAL_HALF_WIDTH - .52) * Math.min(1, approach * 2.5);
  const safeMouth = GOAL_HALF_WIDTH - BALL_RADIUS - POST_RADIUS - .25;
  if (Math.abs(dz) < 1 && Math.abs(position.x) < safeMouth) targetX = position.x;
  return { end, goalZ, dz, approach, targetX, safeMouth, foot: chooseFinesseFoot(position.x, targetX, end) };
}

export function shotPlacement(position, intended, power, type, goalEnd = null, rng = Math.random, shooterState = null) {
  const aim = shotAim(position, intended, goalEnd);
  const p = THREE.MathUtils.clamp(power, 0, 1);
  const side = Math.sign(intended?.x || 0) || Math.sign(position.x) || 1;
  const baseX = type === 'blitz' ? side * (GOAL_HALF_WIDTH - .54)
    : type === 'panenka' && Math.abs(intended?.x || 0) < .2 ? (rng() - .5) * .65 : aim.targetX;

  let balancePenalty = 0;
  if (shooterState && type !== 'panenka') {
    const speedRatio = THREE.MathUtils.clamp((shooterState.speed || 0) / 7.2, 0, 1);
    const goalDir = new THREE.Vector3(-position.x, 0, aim.goalZ - position.z).normalize();
    const bodyAlign = shooterState.direction ? THREE.MathUtils.clamp(shooterState.direction.dot(goalDir), -1, 1) : 1;
    const offAngle = Math.max(0, 1 - bodyAlign) * .65;
    balancePenalty = speedRatio * .42 + offAngle;
  }

  const spreadScale = type === 'panenka' ? .35 : type === 'chip' ? .75 : 1;
  const xSpread = (.16 + Math.max(0, p - .45) * 3.4 + balancePenalty * 1.45) * spreadScale;
  const ySpread = (.14 + Math.max(0, p - .50) * 2.5 + balancePenalty * 1.15) * spreadScale;
  const baseY = type === 'blitz' ? 2.08 : type === 'panenka' ? 1.38
    : type === 'low' ? .15 : type === 'rising' ? 1.85 : type === 'dipping' ? 1.05
    : type === 'chip' ? 1.42 + p * .45 : .42 + 1.65 * p;
  return {
    targetX: THREE.MathUtils.clamp(baseX + (rng() * 2 - 1) * xSpread, -6.4, 6.4),
    goalHeight: Math.max(.12, baseY + (rng() * 2 - 1) * ySpread),
    goalEnd: aim.end,
    allowMiss: true,
  };
}

export function chargedShotType({ base, power, blitz, foot, reverseFoot, freeKick, down }) {
  if (base === 'chip') return 'chip';
  if (freeKick && down && power >= .20 && power <= .30) return 'low';
  if (base === 'finesse' && blitz) return 'blitz';
  if (foot === 'outside' && (base === 'finesse' || (base === 'shot' && reverseFoot))) return 'trivela';
  if (base === 'finesse') return 'finesse';
  return freeKick ? 'free_curve' : 'shot';
}

export function contactShotType(action, code, keys, isDoubleTap) {
  if (!SHOT_TYPES.has(action.type)) return null;
  const p = action.power;
  if (p >= .9 && (code === 'KeyW' || code === 'KeyD') && isDoubleTap) return 'low';
  if (action.delay > .18 || action.delay < 0) return null;
  if (code === 'KeyD' && keys.has('ArrowLeft') && p > .7) return 'rising';
  if ((code === 'KeyC' || code === 'ArrowRight') && keys.has('KeyC') && keys.has('ArrowRight') && p >= .6 && p <= .8) return 'dipping';
  if (code === 'KeyD' && !keys.has('ArrowLeft') && p >= .5 && p <= .7) return 'knuckle';
  return null;
}

export function cornerTarget(side, power) {
  const far = power >= .625;
  return {
    post: far ? 'far' : 'near',
    target: new THREE.Vector3((far ? -1 : 1) * side * 2.2, 1.55, GOAL_Z + 3.1),
  };
}

export function targetedKickParameters(position, target, type, power = .7) {
  const flat = new THREE.Vector3(target.x - position.x, 0, target.z - position.z);
  const distance = Math.max(.01, flat.length());
  flat.normalize();
  if (GROUND_PASS_TYPES.has(type)) {
    const arrival = THREE.MathUtils.clamp(.34 + distance / 20, .55, 2.2);
    const requiredSpeed = distance / arrival + GROUND_PASS_DECELERATION * arrival / 2;
    const base = THREE.MathUtils.clamp(requiredSpeed, 10, 38);
    const runTempo = type === 'driven_pass' ? 1.42 : type === 'through' ? 1.22 : 1;
    return { velocity: flat.multiplyScalar(base * (1 + .12 * power) * runTempo).setY(.08), spin: 0 };
  }
  const isCross = ['corner_cross', 'practice_cross', 'cross'].includes(type);
  const speed = isCross ? Math.max(14 + power * 9, distance * .12 + 12)
    : Math.max(11 + power * 3, distance * .45 + 8);
  const time = -Math.log(Math.max(.05, 1 - distance * .1 / speed)) / .1;
  const targetY = target.y > .15 ? target.y : (isCross ? 1.55 : .45);
  const lift = THREE.MathUtils.clamp((targetY - position.y + 4.905 * time * time) / time, isCross ? 2.4 : 3.2, 14);
  return { velocity: flat.multiplyScalar(speed).setY(lift), spin: 0 };
}

export function aerialStrikePlan(ball, player, keys, setPieceCross = false) {
  if (ball.scored || ball.kickCooldown > 0 || ball.wasControlled) return null;
  const feed = ['training_cross', 'corner_cross', 'practice_cross', 'cross'].includes(ball.flightType);
  if (!feed && ball.position.y < .43) return null;
  const rx = ball.position.x - player.position.x, rz = ball.position.z - player.position.z;
  const vx = ball.velocity.x - (player.velocity?.x || 0), vz = ball.velocity.z - (player.velocity?.z || 0);
  const speed2 = vx * vx + vz * vz;
  const closest = speed2 > .1 ? THREE.MathUtils.clamp(-(rx * vx + rz * vz) / speed2, 0, .45) : 0;
  const predictedDistance = Math.hypot(rx + vx * closest, rz + vz * closest);
  if (predictedDistance > 1.35 || Math.hypot(rx, rz) > 7) return null;
  const distance = Math.hypot(rx, rz);
  const speed = Math.sqrt(speed2);
  const crossingReach = Math.sqrt(Math.max(0, 1.35 ** 2 - predictedDistance ** 2));
  const entryTime = speed > .1 ? closest - crossingReach / speed : 0;
  const delay = distance <= 1.5 ? .08 : THREE.MathUtils.clamp(entryTime, .04, .30);
  const contactDistance = Math.hypot(rx + vx * delay, rz + vz * delay);
  if (contactDistance > 1.7 || entryTime > .30) return null;
  const y = Math.max(BALL_RADIUS, ball.position.y + ball.velocity.y * delay - 4.905 * delay * delay);
  if (y > 2.25) return null;
  const goalEnd = player.position.z >= 0 ? 1 : -1;
  const goalDirection = new THREE.Vector3(-player.position.x, 0, goalEnd * -GOAL_Z - player.position.z).normalize();
  const facingAway = player.direction.dot(goalDirection) < -.1;
  let type;
  if (keys.has('KeyC') && keys.has('ArrowLeft') && y >= 1.05 && facingAway) type = 'bicycle';
  else if ((keys.has('ShiftLeft') || keys.has('ShiftRight')) && keys.has('ArrowRight') && y >= .55 && y <= 1.6) type = 'diving_header';
  else if (setPieceCross && y >= .75) type = 'header';
  else if (feed && ball.position.y < .45 && ball.recentBounce < .5) type = 'half_volley';
  else if (y >= .40) type = 'volley';
  else if (feed && (ball.recentBounce < .5 || ball.velocity.y < 0 || ball.position.y < .4)) type = 'half_volley';
  else return null;
  return { type, delay, direction: goalDirection, height: y };
}

export function knuckleWobble(type, age) {
  return type === 'knuckle' ? .85 * Math.sin(age * 17) * Math.exp(-age * .12) : 0;
}

export function verticalAirAcceleration(type, horizontalSpeed) {
  const ratio = THREE.MathUtils.clamp(horizontalSpeed / 25, 0, 1.25);
  const coefficient = type === 'dipping' ? -2.4
    : type === 'rising' ? 1.8
    : type === 'chip' ? 1.15
    : type === 'panenka' ? 1.35 : 0;
  return coefficient * ratio * ratio;
}