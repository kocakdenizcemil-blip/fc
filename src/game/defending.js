import * as THREE from 'three';
import { createTrainingDummy } from './training.js';
import { BALL_RADIUS, GOAL_HALF_WIDTH, GOAL_HEIGHT } from './dimensions.js';
import { PLAYER_RIG_OFFSET_Z } from './player.js';

const clamp = THREE.MathUtils.clamp;
const smooth = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const LAUNCH = .09, GROUNDED = .48, RECOVERY = .42;

export function keeperDivePose(elapsed, flightDuration, jumpHeight) {
  const total = LAUNCH + flightDuration + GROUNDED + RECOVERY;
  let phase, angle, hipHeight, reach, travel, slide;
  if (elapsed < LAUNCH) {
    const t = smooth(elapsed / LAUNCH);
    phase = 'launch'; angle = .24 * t; hipHeight = .92 - .12 * t;
    reach = .65 * t; travel = .06 * t; slide = 0;
  } else if (elapsed < LAUNCH + flightDuration) {
    const t = clamp((elapsed - LAUNCH) / flightDuration, 0, 1);
    const easeOut = 1 - (1 - t) * (1 - t);
    phase = 'flight';
    angle = THREE.MathUtils.lerp(.24, 1.52, smooth(t * 1.65));
    hipHeight = THREE.MathUtils.lerp(.80, .20, smooth(t)) + Math.sin(Math.PI * t) * jumpHeight;
    reach = THREE.MathUtils.lerp(.65, 1.05, smooth(t * 2.8));
    travel = THREE.MathUtils.lerp(.06, .88, easeOut);
    slide = 0;
  } else if (elapsed < LAUNCH + flightDuration + GROUNDED) {
    const t = clamp((elapsed - LAUNCH - flightDuration) / GROUNDED, 0, 1);
    phase = 'ground'; angle = 1.52; hipHeight = .20; reach = 1.02;
    travel = THREE.MathUtils.lerp(.88, 1.0, 1 - (1 - t) * (1 - t));
    slide = t;
  } else {
    const t = smooth((elapsed - LAUNCH - flightDuration - GROUNDED) / RECOVERY);
    phase = 'recover'; angle = 1.52 * (1 - t); hipHeight = THREE.MathUtils.lerp(.20, .92, t);
    reach = 1 - t; travel = 1; slide = 1;
  }
  const support = .88 * Math.cos(angle) + .36 * Math.sin(angle) + .01;
  hipHeight = Math.max(hipHeight, support);
  return { phase, angle, hipHeight, reach, travel, slide, progress: clamp(elapsed / total, 0, 1), total };
}

export function sweepCapsule(start, finish, a, b, radius) {
  const ray = finish.clone().sub(start), axis = b.clone().sub(a), origin = start.clone().sub(a);
  const rr = ray.lengthSq(), aa = axis.lengthSq();
  if (rr < 1e-14 || aa < 1e-14) return null;
  const nearest = (point) => a.clone().addScaledVector(axis, clamp(point.clone().sub(a).dot(axis) / aa, 0, 1));
  const inside = start.clone().sub(nearest(start));
  if (inside.lengthSq() <= radius * radius) {
    if (inside.dot(ray) >= 0) return null;
    const normal = inside.lengthSq() > 1e-10 ? inside.normalize() : ray.clone().normalize().negate();
    return { t: 0, point: start.clone(), normal };
  }
  const ar = axis.dot(ray), ao = axis.dot(origin), ro = ray.dot(origin);
  const A = aa * rr - ar * ar;
  const B = aa * ro - ao * ar;
  const C = aa * origin.lengthSq() - ao * ao - radius * radius * aa;
  const candidates = [];
  const h = B * B - A * C;
  if (Math.abs(A) > 1e-14 && h >= 0) {
    const t = (-B - Math.sqrt(h)) / A;
    const y = ao + t * ar;
    if (t >= 0 && t <= 1 && y > 0 && y < aa) candidates.push(t);
  }
  for (const cap of [a, b]) {
    const diff = start.clone().sub(cap), q = diff.dot(ray);
    const disc = q * q - rr * (diff.lengthSq() - radius * radius);
    if (disc < 0) continue;
    const t = (-q - Math.sqrt(disc)) / rr;
    if (t >= 0 && t <= 1) candidates.push(t);
  }
  if (!candidates.length) return null;
  const t = Math.min(...candidates), point = start.clone().addScaledVector(ray, t);
  const normal = point.clone().sub(nearest(point)).normalize();
  return { t, point, normal };
}

export class GoalkeeperAI {
  constructor(player, end) {
    this.player = player;
    this.end = end;
    this.goalZ = end * 52.5;
    this.random = Math.random;
    this.reset();
  }

  reset() {
    this.player.reset();
    this.player.position.set(0, 0, this.goalZ - this.end * .85);
    this.player.direction.set(0, 0, -this.end);
    this.player.group.rotation.y = Math.atan2(-this.player.direction.x, -this.player.direction.z);
    this.player.markers.visible = false;
    this.diveTime = 0; this.diveElapsed = 0; this.diveSide = 1; this.diveTarget = 0;
    this.diveStartX = 0; this.diveStartZ = this.goalZ - this.end * .85;
    this.diveLandingX = 0; this.diveLandingZ = this.diveStartZ;
    this.divePhase = 'ready'; this.pose = { angle: 0, hipHeight: .92, reach: 0 };
    this.reacted = false; this.lastFlightAge = 0; this.saveCooldown = 0; this.saves = 0; this.lastContact = null;
    this.holdingBall = false; this.holdTime = 0;
  }

  beginDive(ball, time) {
    this.reacted = true;
    const t = clamp(time, 0, .92);
    const curve = (ball.spin || 0) * ball.velocity.z * .29;
    this.diveTarget = clamp(ball.position.x + ball.velocity.x * t + .5 * curve * t * t, -4.4, 4.4);
    // On a Panenka penalty, the keeper almost always commits early to one corner
    if (ball.flightType === 'panenka' && Math.abs(this.diveTarget) < 1.1 && this.random() < .88) {
      this.diveTarget = (this.random() < .5 ? -1 : 1) * 2.65;
    }
    this.diveStartX = this.player.position.x;
    this.diveStartZ = this.player.position.z;
    this.diveSide = Math.sign(this.diveTarget - this.diveStartX) || 1;
    const delta = this.diveTarget - this.diveStartX;
    const hipTarget = Math.abs(delta) < .65 ? this.diveStartX + this.diveSide * .55
      : this.diveTarget - this.diveSide * .48;
    this.diveLandingX = clamp(this.diveStartX + clamp(hipTarget - this.diveStartX, -3.2, 3.2), -3.75, 3.75);
    this.diveLandingZ = this.diveStartZ - this.end * clamp(Math.abs(delta) * .12, .05, .45);
    const predictedY = Math.max(BALL_RADIUS, ball.position.y + ball.velocity.y * t - .5 * 9.81 * t * t);
    this.jumpHeight = clamp(.08 + Math.max(0, predictedY - .45) * .88, .08, 1.45);
    this.flightDuration = clamp(2 * Math.max(.1, t - LAUNCH), .36, .88);
    this.diveElapsed = 0;
    this.diveTime = LAUNCH + this.flightDuration + GROUNDED + RECOVERY;
    this.divePhase = 'launch';
    this.player.velocity.set(0, 0, 0);
    this.player.speed = 0;
  }

  update(dt, ball) {
    if (!this.player.group.visible) return;
    this.saveCooldown = Math.max(0, this.saveCooldown - dt);

    if (this.holdingBall) {
      this.holdTime += dt;
      ball.position.set(
        this.player.position.x + this.player.direction.x * .38,
        1.05,
        this.player.position.z + this.player.direction.z * .38
      );
      ball.velocity.set(0, 0, 0);
      ball.syncMesh();
      this.player.update(dt, 0, 0, false, false, { x: 0, z: -this.end }, false, true);
      if (this.holdTime >= 1.1) {
        this.holdingBall = false;
        this.holdTime = 0;
        const side = (this.random() < .5 ? -1 : 1) * (8 + this.random() * 10);
        ball.velocity.set(side * .35, 5.5, -this.end * (14 + this.random() * 6));
        ball.wasControlled = false;
        ball.kickCooldown = .35;
        ball.flightType = 'pass';
      }
      this.player.markers.visible = false;
      return;
    }

    const age = ball.flightAge || 0;
    if (age < this.lastFlightAge - .05 || ball.wasControlled) this.reacted = false;
    this.lastFlightAge = age;
    const toward = ball.velocity.z * this.end;
    const visualZ = this.player.position.z - this.end * Math.abs(PLAYER_RIG_OFFSET_Z);
    const contactZ = visualZ - this.end * (.27 + BALL_RADIUS);
    const distance = (contactZ - ball.position.z) * this.end;
    const time = toward > .2 ? distance / toward : Infinity;
    const shot = !ball.wasControlled && !ball.scored && toward > 2.8 && distance > 0 && distance < 26;
    if (this.divePhase === 'ready' && shot && !this.reacted && time < .82 && age > .06) this.beginDive(ball, time);

    if (this.divePhase !== 'ready') {
      this.diveElapsed += dt;
      const pose = keeperDivePose(this.diveElapsed, this.flightDuration, this.jumpHeight);
      this.diveTime = Math.max(0, pose.total - this.diveElapsed);
      this.divePhase = pose.phase;
      this.pose = { ...pose, side: this.diveSide };
      this.player.position.x = THREE.MathUtils.lerp(this.diveStartX, this.diveLandingX, pose.travel);
      this.player.position.z = THREE.MathUtils.lerp(this.diveStartZ, this.diveLandingZ, pose.travel);
      this.player.setKeeperPose(this.pose);
      this.player.update(dt, 0, 0, false, false, { x: 0, z: -this.end }, false, true);
      if (this.diveTime <= 0) {
        this.divePhase = 'ready'; this.pose = { angle: 0, hipHeight: .92, reach: 0, side: this.diveSide };
        this.player.endSkill();
      }
    } else {
      const ballDistToGoal = Math.abs(this.goalZ - ball.position.z);
      const inDangerZone = ballDistToGoal < 24 && Math.abs(ball.position.x) < 22;
      const rushDepth = inDangerZone ? clamp((24 - ballDistToGoal) * .22, .85, 4.8) : .85;
      const desiredZ = this.goalZ - this.end * rushDepth;

      const lineRatio = clamp(rushDepth / Math.max(2, ballDistToGoal), .15, .48);
      const targetX = clamp(ball.position.x * lineRatio, -3.1, 3.1);

      const dx = targetX - this.player.position.x;
      const dz = desiredZ - this.player.position.z;
      const moveX = Math.abs(dx) > .08 ? clamp(dx * 2.2, -1, 1) : 0;
      const moveZ = Math.abs(dz) > .08 ? clamp(dz * 2.2, -1, 1) : 0;
      const facing = new THREE.Vector3(ball.position.x - this.player.position.x, 0, ball.position.z - this.player.position.z).normalize();
      if (facing.lengthSq() < .01) facing.set(0, 0, -this.end);
      this.player.update(dt, moveX, moveZ, inDangerZone && Math.hypot(dx, dz) > 1.5, false, facing);
      this.player.position.x = clamp(this.player.position.x, -3.5, 3.5);
      this.player.position.z = clamp(this.player.position.z, Math.min(this.goalZ - this.end * .65, this.goalZ - this.end * 6.5), Math.max(this.goalZ - this.end * .65, this.goalZ - this.end * 6.5));
    }
    this.player.markers.visible = false;
  }

  colliders() {
    const pose = this.pose || { angle: 0, hipHeight: .92, reach: 0 };
    const side = pose.side || this.diveSide || 1;
    const axis = new THREE.Vector3(side * Math.sin(pose.angle), Math.cos(pose.angle), 0);
    const hip = new THREE.Vector3(this.player.position.x, pose.hipHeight,
      this.player.position.z - this.end * Math.abs(PLAYER_RIG_OFFSET_Z));
    const point = amount => hip.clone().addScaledVector(axis, amount);
    const parts = [{ a: point(-.75), b: point(.85), radius: .28, part: 'body' }];
    if (pose.reach > .2) parts.push({ a: point(.58), b: point(1.34), radius: .24, part: 'hands' });
    return parts;
  }

  trySave(ball) {
    if (!this.player.group.visible || ball.scored || ball.wasControlled || this.saveCooldown > 0 || this.holdingBall ||
        ball.velocity.z * this.end <= 1) return false;
    const start = ball.previousPosition || ball.position.clone().addScaledVector(ball.velocity, -1 / 120);
    const finish = ball.position;
    let earliest = null;
    for (const capsule of this.colliders()) {
      const hit = sweepCapsule(start, finish, capsule.a, capsule.b, capsule.radius + BALL_RADIUS);
      if (hit && (!earliest || hit.t < earliest.t)) earliest = { ...hit, part: capsule.part };
    }
    if (!earliest) return false;
    const normalSpeed = ball.velocity.dot(earliest.normal);
    if (normalSpeed >= 0) return false;
    const incomingSpeed = ball.velocity.length();

    if (incomingSpeed < 16.5 && Math.abs(this.pose?.angle || 0) < .65 && ball.position.y < 1.85) {
      this.holdingBall = true;
      this.holdTime = 0;
      ball.velocity.set(0, 0, 0);
      ball.position.copy(earliest.point);
      ball.assistedGoal = 0; ball.assistCorner = false; ball.assistWaypoint = null;
      ball.flightType = null; ball.wasControlled = false;
      ball.syncMesh();
      this.saveCooldown = .35; this.saves++;
      this.lastContact = { part: 'catch', position: ball.position.clone() };
      return true;
    }

    const tangent = ball.velocity.clone().addScaledVector(earliest.normal, -normalSpeed);
    ball.velocity.copy(tangent.multiplyScalar(.84)).addScaledVector(earliest.normal, -normalSpeed * .45);
    if (ball.velocity.z * this.end > 0) ball.velocity.z = -this.end * Math.max(1.2, Math.abs(normalSpeed) * .25);
    if (Math.abs(ball.velocity.x) < 2.5) {
      ball.velocity.x += (Math.sign(ball.position.x - this.player.position.x) || this.diveSide) * 3.2;
    }
    ball.velocity.y = clamp(ball.velocity.y, -4.5, 5.5);
    if (ball.velocity.length() > incomingSpeed * .88) ball.velocity.setLength(incomingSpeed * .88);
    ball.position.copy(earliest.point).addScaledVector(earliest.normal, .006);
    if (ball.previousPosition) ball.previousPosition.copy(ball.position);
    ball.spin = (ball.spin || 0) * .4;
    ball.assistedGoal = 0; ball.assistCorner = false; ball.assistWaypoint = null;
    ball.flightType = null; ball.flightGravity = 9.81;
    ball.kickCooldown = .32; ball.wasControlled = false;
    ball.syncMesh();
    this.saveCooldown = .20; this.saves++;
    this.lastContact = { part: earliest.part, position: ball.position.clone() };
    return true;
  }
}

export function createTrainingWall(scene, makePlayer = null) {
  const actors = [];
  const members = Array.from({length: 4}, (_, index) => {
    if (makePlayer) {
      const actor = makePlayer(index);
      actor.markers.visible = false;
      actor.group.visible = false;
      actors.push(actor);
      return actor.group;
    }
    const group = createTrainingDummy(scene).group;
    group.children.at(-1).visible = false;
    group.children[0].material.color.set(0x8ad13c);
    return group;
  });
  let shown = false, jump = 0, cooldown = 0, hits = 0;
  return {
    members,
    place(ballPosition, end = -1) {
      const goal = new THREE.Vector3(0, 0, end * 52.5);
      const delta = goal.sub(ballPosition).setY(0);
      const distance = delta.length();
      const towardGoal = delta.normalize();
      if (towardGoal.lengthSq() < .01) towardGoal.set(0, 0, end);
      const center = ballPosition.clone().addScaledVector(towardGoal, Math.min(9.15, Math.max(3, distance * .55)));
      const right = new THREE.Vector3(-towardGoal.z, 0, towardGoal.x);
      center.addScaledVector(right, -.85 * Math.sign(ballPosition.x || 1) * Math.sign(right.x || 1));
      members.forEach((group, i) => {
        group.position.copy(center).addScaledVector(right, (i - 1.5) * .61).setY(0);
        group.rotation.y = Math.atan2(towardGoal.x, towardGoal.z);
        group.visible = true;
      });
      shown = true; jump = 0; cooldown = 0; hits = 0;
    },
    hide() { shown = false; members.forEach(group => { group.visible = false; group.position.y = 0; }); },
    update(dt, ball) {
      if (!shown) return false;
      cooldown = Math.max(0, cooldown - dt);
      const center = members[1].position;
      const distance = Math.hypot(center.x - ball.position.x, center.z - ball.position.z);
      if (!ball.wasControlled && ball.velocity.length() > 5 && distance < 8 && jump <= 0) jump = .6;
      if (jump > 0) jump = Math.max(0, jump - dt);
      const height = jump > 0 ? Math.sin(Math.PI * (1 - jump / .6)) * .28 : 0;
      members.forEach(group => { group.position.y = height; });
      actors.forEach(actor => { actor.speed = 0; actor.updateAnimation(dt); actor.markers.visible = false; });
      if (cooldown || ball.wasControlled || ball.scored || ball.position.y > 1.85 + height) return false;
      for (const group of members) {
        const dx = ball.position.x - group.position.x, dz = ball.position.z - group.position.z;
        const d = Math.hypot(dx, dz);
        if (d > .33 + BALL_RADIUS || d < .0001) continue;
        const normal = new THREE.Vector3(dx / d, 0, dz / d);
        const incoming = ball.velocity.dot(normal);
        if (incoming >= 0) continue;
        ball.velocity.addScaledVector(normal, -1.45 * incoming);
        ball.velocity.y = Math.max(ball.velocity.y * .5, .8);
        ball.position.addScaledVector(normal, .33 + BALL_RADIUS - d + .02);
        ball.assistedGoal = 0; ball.assistCorner = false; ball.assistWaypoint = null;
        ball.syncMesh(); cooldown = .25; hits++; return true;
      }
      return false;
    },
    get visible() { return shown; },
    get hits() { return hits; },
  };
}