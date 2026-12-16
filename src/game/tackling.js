import * as THREE from 'three';

/** Geometric tackle check shared by the player and AI. The body between a
 * defender and the ball matters; shielding widens that protected cone. This
 * is deliberately an approximation, not a full collision/foul simulation. */
export function assessTackle(defender, carrier, ball, reach = 1.36) {
  if (!defender || !carrier || !ball || ball.position.y > .72) return { possible: false, reason: 'height' };
  const dx = defender.position.x - carrier.position.x;
  const dz = defender.position.z - carrier.position.z;
  const bx = ball.position.x - carrier.position.x;
  const bz = ball.position.z - carrier.position.z;
  const bodyDistance = Math.hypot(dx, dz);
  const ballDistance = Math.hypot(ball.position.x - defender.position.x, ball.position.z - defender.position.z);
  const ballOffset = Math.hypot(bx, bz);
  const fx = ballOffset > .15 ? bx / ballOffset : carrier.direction.x;
  const fz = ballOffset > .15 ? bz / ballOffset : carrier.direction.z;
  const front = bodyDistance > .001 ? (dx * fx + dz * fz) / bodyDistance : -1;
  const facingLength = Math.hypot(carrier.direction.x, carrier.direction.z) || 1;
  const bodyFront = bodyDistance > .001
    ? (dx * carrier.direction.x + dz * carrier.direction.z) / (bodyDistance * facingLength) : -1;
  const shield = Boolean(carrier.shielding);

  // Closest point on the defender -> ball segment to the carrier's centre.
  // If the centre lies between them, a foot cannot pass through the body.
  const vx = bx - dx, vz = bz - dz, segment2 = vx * vx + vz * vz;
  const t = segment2 > .0001 ? THREE.MathUtils.clamp(-(dx * vx + dz * vz) / segment2, 0, 1) : 0;
  const bodyLine = Math.hypot(dx + vx * t, dz + vz * t);
  const bodyBlocks = (t > .05 && t < .95 && bodyLine < (shield ? .47 : .34)) ||
    front < (shield ? .12 : -.25) || bodyFront < -.25;
  if (bodyDistance > 1.8 || ballDistance > reach) return { possible: false, reason: 'reach', front, bodyFront, ballDistance, bodyDistance };
  if (bodyBlocks) return { possible: false, reason: 'body', front, bodyFront, ballDistance, bodyDistance };
  return { possible: true, reason: 'open', front, bodyFront, ballDistance, bodyDistance };
}

/** Choose a flank when the ball is hidden by the carrier. Without this the
 * defender would simply run through the opponent's back to win possession. */
export function pressTarget(defender, carrier, ball, side = 1) {
  const towardBall = new THREE.Vector3(ball.position.x - carrier.position.x, 0,
    ball.position.z - carrier.position.z);
  if (towardBall.lengthSq() < .05) towardBall.copy(carrier.direction).setY(0);
  if (towardBall.lengthSq() < .05) towardBall.set(0, 0, -1);
  towardBall.normalize();
  const relative = defender.position.clone().sub(carrier.position).setY(0);
  const d = relative.length();
  const behind = d > .001 ? relative.dot(towardBall) / d : -1;
  if (d < 3.2 && behind < .16) {
    const right = new THREE.Vector3(-towardBall.z, 0, towardBall.x);
    const lateral = relative.dot(right);
    const flank = Math.abs(lateral) > .22 ? Math.sign(lateral) : side;
    // Go around the shoulder toward the ball-facing side. A waypoint held
    // behind the carrier would make the defender orbit forever against C.
    return carrier.position.clone().addScaledVector(right, flank * 1.18)
      .addScaledVector(towardBall, .90).setY(0);
  }
  return ball.position.clone().addScaledVector(carrier.velocity || new THREE.Vector3(), .10).setY(0);
}

/** Opponents have bodies; a presser cannot run straight through the carrier. */
export function keepOutsideCarrier(defender, carrier, minimum = .78) {
  const offset = defender.position.clone().sub(carrier.position).setY(0);
  const d = offset.length();
  if (d >= minimum) return;
  if (d < .001) offset.copy(carrier.direction).multiplyScalar(-1).setY(0);
  if (offset.lengthSq() < .001) offset.set(0, 0, 1);
  offset.normalize();
  defender.position.x = carrier.position.x + offset.x * minimum;
  defender.position.z = carrier.position.z + offset.z * minimum;
  // Remove the velocity pushing through the carrier, but keep tangential run.
  if (defender.velocity) {
    const intoBody = defender.velocity.x * offset.x + defender.velocity.z * offset.z;
    if (intoBody < 0) defender.velocity.addScaledVector(offset, -intoBody);
  }
}
