import * as THREE from 'three';

const flatDistance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

export function selectReceiver(passer, teammates, intended, kind = 'pass', goalEnd = -1) {
  const candidates = teammates.filter(actor => actor && actor !== passer && actor.group?.visible !== false && !actor.isGoalkeeper);
  if (!candidates.length) return null;
  const facing = new THREE.Vector3(intended?.x || 0, 0, intended?.z || 0);
  if (facing.lengthSq() < .001) facing.copy(passer.direction).setY(0);
  if (facing.lengthSq() < .001) facing.set(0, 0, goalEnd);
  facing.normalize();
  const goalZ = goalEnd * 52.5;
  const cross = ['cross', 'practice_cross', 'corner_cross'].includes(kind);
  let best = null, bestScore = -Infinity;
  for (const actor of candidates) {
    const delta = actor.position.clone().sub(passer.position).setY(0);
    const distance = Math.max(.01, delta.length());
    const alignment = delta.normalize().dot(facing);
    if (!cross && alignment < .12) continue;
    const boxDepth = (goalZ - actor.position.z) * goalEnd;
    const inBox = Math.abs(actor.position.x) <= 19 && boxDepth >= -1 && boxDepth <= 22;
    const score = cross
      ? (inBox ? 12 : 0) - Math.abs(actor.position.x) * .18 - Math.abs(boxDepth - 8) * .13 - distance * .015
      : alignment * 4.6 - distance * .032 + (kind.includes('through') ? (actor.position.z - passer.position.z) * goalEnd * .03 : 0);
    if (score > bestScore) { bestScore = score; best = actor; }
  }
  return best;
}

/** FC 27 Precision Through Passes: strictly honours the user's directional input
 * instead of auto-steering away from the aimed lane. */
export function receiverPoint(receiver, kind = 'pass', goalEnd = -1, intended = null) {
  const point = receiver.position.clone();
  const velocity = receiver.velocity || new THREE.Vector3();
  if (kind.includes('through')) {
    const lead = new THREE.Vector3(intended?.x || 0, 0, intended?.z || 0);
    if (lead.lengthSq() < .001) lead.set(0, 0, goalEnd);
    lead.normalize();
    const runningWithPass = Math.max(0, velocity.x * lead.x + velocity.z * lead.z);
    point.addScaledVector(lead, 3.6 + Math.min(2.4, runningWithPass * .42));
    const lateral = new THREE.Vector3(velocity.x, 0, velocity.z)
      .addScaledVector(lead, -velocity.dot(lead));
    point.addScaledVector(lateral, .08);
  } else point.addScaledVector(velocity, .22);
  point.x = THREE.MathUtils.clamp(point.x, -32.5, 32.5);
  point.z = THREE.MathUtils.clamp(point.z, -50.2, 50.2);
  point.y = ['cross', 'practice_cross', 'corner_cross'].includes(kind) ? 1.35
    : kind.startsWith('lob_') ? .5 : .11;
  return point;
}

export function throughRunTarget(target, runDirection, ballVelocity) {
  const point = target.clone();
  const run = new THREE.Vector3(runDirection?.x || 0, 0, runDirection?.z || 0);
  const flight = new THREE.Vector3(ballVelocity?.x || 0, 0, ballVelocity?.z || 0);
  if (run.lengthSq() < .001 || flight.lengthSq() < .001) return point;
  run.normalize(); flight.normalize();
  const continuation = 2 * THREE.MathUtils.smoothstep(run.dot(flight), .86, .96);
  point.addScaledVector(run, continuation);
  point.x = THREE.MathUtils.clamp(point.x, -32.5, 32.5);
  point.z = THREE.MathUtils.clamp(point.z, -50.5, 50.5);
  return point;
}

export function waitForThroughRun(ball, actor) {
  if (!['through', 'lob_through'].includes(ball.flightType)) return false;
  const velocity = actor.velocity;
  const speed = Math.hypot(velocity?.x || 0, velocity?.z || 0);
  if (speed < 2) return false;
  const dx = velocity.x / speed, dz = velocity.z / speed;
  const incomingAlongRun = ball.velocity.x * dx + ball.velocity.z * dz;
  if (incomingAlongRun < speed + 1.2) return false;
  const along = (ball.position.x - actor.position.x) * dx + (ball.position.z - actor.position.z) * dz;
  return along < .04;
}

export const PASS_RECEIVE_RADIUS = .85;
export const FIRST_TOUCH_MAX_HEIGHT = .72;

export function canFirstTouch(ball, actor) {
  if (ball.scored || ball.outOfPlay || ball.wasControlled || ball.kickCooldown > 0 ||
      ball.position.y >= FIRST_TOUCH_MAX_HEIGHT || ball.distanceFrom(actor) >= PASS_RECEIVE_RADIUS) return false;
  const dx = ball.position.x - actor.position.x, dz = ball.position.z - actor.position.z;
  const vx = ball.velocity.x - (actor.velocity?.x || 0), vz = ball.velocity.z - (actor.velocity?.z || 0);
  return Math.hypot(ball.velocity.x, ball.velocity.z) > .4 && dx * vx + dz * vz < 0;
}

export function selectFirstTouchReceiver(passer, teammates, intended, kind, goalEnd, ballPosition) {
  const facing = new THREE.Vector3(intended?.x || 0, 0, intended?.z || 0);
  if (facing.lengthSq() < .001) facing.copy(passer.direction).setY(0);
  if (facing.lengthSq() < .001) facing.set(0, 0, goalEnd);
  facing.normalize();
  const pool = teammates.filter(actor => {
    if (actor === passer) return true;
    if (!actor) return false;
    const delta = receiverPoint(actor, kind, goalEnd, facing).sub(ballPosition).setY(0);
    const length = delta.length();
    return length >= 1 && delta.dot(facing) / length >= .12;
  });
  return selectReceiver(passer, pool, facing, kind, goalEnd);
}

export function selectAIOutlet(passer, teammates, opponents, goalEnd, ballPosition = passer.position, exclude = null) {
  let best = null, bestScore = -Infinity;
  for (const actor of teammates) {
    if (!actor || actor === passer || actor === exclude || actor.group?.visible === false || actor.isGoalkeeper) continue;
    const progress = (actor.position.z - passer.position.z) * goalEnd;
    const distance = flatDistance(actor.position, passer.position);
    if (progress < -1 || distance < 3 || distance > 28) continue;
    const point = receiverPoint(actor, 'pass', goalEnd);
    const dx = point.x - ballPosition.x, dz = point.z - ballPosition.z;
    const length2 = dx * dx + dz * dz;
    if (length2 < 4 || dz * goalEnd < .15) continue;
    let laneSpace = Infinity, targetSpace = Infinity;
    for (const opponent of opponents) {
      const ox = opponent.position.x - ballPosition.x, oz = opponent.position.z - ballPosition.z;
      const t = Math.max(0, Math.min(1, (ox * dx + oz * dz) / length2));
      if (t > .06 && t < .94) laneSpace = Math.min(laneSpace, Math.hypot(ox - t * dx, oz - t * dz));
      targetSpace = Math.min(targetSpace, flatDistance(opponent.position, point));
    }
    if (laneSpace < 1 || targetSpace < 1.8) continue;
    const score = Math.min(progress, 18) * .16 + Math.min(targetSpace, 10) * .22 +
      Math.min(laneSpace, 6) * .16 - distance * .07;
    if (score > bestScore) { best = actor; bestScore = score; }
  }
  return best;
}

export function receiverDistance(passer, receiver) { return flatDistance(passer.position, receiver.position); }