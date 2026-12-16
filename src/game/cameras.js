import * as THREE from 'three';
import { GOAL_Z, BALL_RADIUS } from './dimensions.js';
import { shotAim } from './shots.js';

const wrap = (angle) => Math.atan2(Math.sin(angle), Math.cos(angle));
export const wrapAngle = wrap;

export function automaticPovView(player, ball, watchBall, aspect = 16 / 9, goalEnd = null) {
  const { goalZ } = shotAim(player.position, player.direction, goalEnd);
  const goal = new THREE.Vector3(0, 1.18, goalZ);
  const goalForward = goal.clone().sub(player.position).setY(0).normalize();
  if (goalForward.lengthSq() < .01) goalForward.set(0, 0, -1);
  const controlYaw = Math.atan2(-goalForward.x, -goalForward.z);
  const bob = Math.sin(player.phase * 2) * Math.min(player.speed / 7, 1) * .012;
  const eye = player.position.clone().addScaledVector(goalForward, .36);
  eye.y = 1.64 + bob;
  const focus = ball.position.clone();
  if (watchBall && !ball.scored) {
    focus.addScaledVector(ball.velocity, .13);
    focus.y = THREE.MathUtils.clamp(focus.y, BALL_RADIUS, 10);
  }
  const angles = (point) => {
    const delta = point.clone().sub(eye);
    return { yaw: Math.atan2(-delta.x, -delta.z), pitch: Math.atan2(delta.y, Math.max(.001, Math.hypot(delta.x, delta.z))) };
  };
  const g = angles(goal), b = angles(focus);
  const relativeYaw = wrap(b.yaw - g.yaw);
  const weight = watchBall ? .72 : .50;
  const yaw = wrap(g.yaw + relativeYaw * weight);
  const pitch = THREE.MathUtils.clamp(THREE.MathUtils.lerp(g.pitch, b.pitch, weight), -1.25, .65);
  const vertNeed = 2 * Math.max(Math.abs(g.pitch - pitch), Math.abs(b.pitch - pitch)) + THREE.MathUtils.degToRad(12);
  const hNeed = Math.max(Math.abs(wrap(g.yaw - yaw)), Math.abs(wrap(b.yaw - yaw))) + THREE.MathUtils.degToRad(8);
  const safeHalfH = Math.min(THREE.MathUtils.degToRad(84), hNeed);
  const vertForHorizontal = 2 * Math.atan(Math.tan(safeHalfH) / Math.max(.6, aspect));
  const fov = THREE.MathUtils.clamp(THREE.MathUtils.radToDeg(Math.max(vertNeed, vertForHorizontal)), 98, 125);
  return { eye, yaw, pitch, controlYaw, goal, focus, fov };
}

export function approachAngle(current, target, alpha) {
  return current + wrap(target - current) * THREE.MathUtils.clamp(alpha, 0, 1);
}

export function broadcastView(focus, aspect = 16 / 9) {
  const z = THREE.MathUtils.clamp(focus.z, -26, 26);
  const x = THREE.MathUtils.clamp(focus.x * .70, -17, 23);
  const eye = new THREE.Vector3(43, 35, z);
  const look = new THREE.Vector3(x, .45 + Math.min(.6, Math.max(0, focus.y || 0) * .2), z);
  const fov = aspect < 1.6 ? THREE.MathUtils.clamp(THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(37 / 2)) * 1.6 / Math.max(.7, aspect))), 37, 70) : 37;
  return { eye, look, fov };
}

/** PES 2021 style low over-the-shoulder free-kick camera that pans left/right with aimOffset. */
export function freeKickView(anchor, ball, aspect = 16 / 9, end = -1, travelled = 0, aimOffset = 0) {
  const goal = new THREE.Vector3(aimOffset, 0, -end * GOAL_Z);
  const forward = goal.clone().sub(anchor).setY(0).normalize();
  if (forward.lengthSq() < .01) forward.set(0, 0, end);
  const right = new THREE.Vector3(-forward.z, 0, forward.x);
  const distance = Math.hypot(goal.x - anchor.x, goal.z - anchor.z);
  const cameraBack = 7.4;
  const advance = THREE.MathUtils.clamp(travelled, 0, Math.max(0, distance - 3)) * .85;
  const eye = anchor.clone().addScaledVector(forward, -cameraBack + advance).addScaledVector(right, -.55);
  eye.y = 2.05 + Math.min(2.2, advance * .16);
  const look = anchor.clone().addScaledVector(forward, Math.min(16, Math.max(6, distance * .72)) + advance * .40);
  look.y = 1.25 + Math.min(.35, Math.max(0, ball.position.y - 1) * .15);
  const fov = aspect < 1.2 ? THREE.MathUtils.clamp(48 * 1.2 / Math.max(.7, aspect), 48, 70) : 48;
  return { eye, look, fov, forward, right, goal };
}