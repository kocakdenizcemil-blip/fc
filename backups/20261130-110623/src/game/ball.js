import * as THREE from 'three';
import { makeBallTexture } from './textures.js';
import { SHOT_TYPES, SHOT_PROFILE, GROUND_PASS_TYPES, GROUND_PASS_DECELERATION, shotAim, targetedKickParameters, knuckleWobble, verticalAirAcceleration } from './shots.js';
import {
  BALL_RADIUS, GOAL_Z, GOAL_HALF_WIDTH, GOAL_HEIGHT, GOAL_DEPTH, POST_RADIUS,
  BOARD_X, BOARD_Z, BOARD_BOTTOM, BOARD_TOP, STADIUM_X, STADIUM_Z, STADIUM_TOP,
  FIELD_WIDTH, FIELD_LENGTH,
} from './dimensions.js';

export { BALL_RADIUS, GOAL_Z } from './dimensions.js';
export const START_BALL = Object.freeze([.25, BALL_RADIUS, -35.42]);
export const GRASS_RESTITUTION = .52;

export function kickParameters(direction, power, type = 'shot', foot = 'inside') {
  const p = THREE.MathUtils.clamp(power, 0, 1);
  const flat = new THREE.Vector3(direction?.x || 0, 0, direction?.z || 0);
  if (flat.lengthSq() < .000001) flat.set(0, 0, -1);
  flat.normalize();
  let speed;
  let lift;
  let spin = 0;
  switch (type) {
    case 'finesse': case 'trivela': case 'free_curve': case 'blitz':
      speed = 12 + 14 * p;
      lift = 1.05 + 3.55 * p;
      spin = (foot === 'outside' ? -1 : 1) * (type === 'blitz' ? 2.3 : .72);
      break;
    case 'chip':
      speed = 9.5 + 7.5 * p;
      lift = 6.8 + 2.8 * p;
      break;
    case 'panenka':
      speed = 8.2 + 3.2 * p;
      lift = 6.2 + 1.4 * p;
      break;
    case 'low': speed = 19 + 15 * p; lift = .08; break;
    case 'knuckle': speed = 18 + 15 * p; lift = 2.2 + 2.1 * p; break;
    case 'dipping': speed = 17 + 12 * p; lift = 6; break;
    case 'rising': speed = 19 + 13 * p; lift = 2.5; break;
    case 'volley': case 'half_volley': speed = 19 + 13 * p; lift = type === 'half_volley' ? .3 : 1.2; break;
    case 'bicycle': speed = 17 + 12 * p; lift = 1.5; break;
    case 'header': case 'diving_header': speed = 13 + 10 * p; lift = .8; break;
    case 'pass':
      speed = 5 + 13 * p;
      lift = .08;
      break;
    case 'driven_pass':
      speed = 13 + 15 * p;
      lift = .06;
      break;
    case 'through':
      speed = 10 + 14 * p;
      lift = .16;
      break;
    case 'cross':
      speed = 8 + 14 * p;
      lift = 3.2 + 5 * p;
      spin = -.25;
      break;
    default:
      speed = 12.5 + 19 * p;
      lift = 1.15 + 5.05 * p;
  }
  return { velocity: flat.multiplyScalar(speed).setY(lift), spin };
}

function predictAtGoal(position, velocity, spin, goalZ, gravity = 9.81, type = 'shot') {
  const dt = 1 / 120;
  let x = position.x, y = position.y, z = position.z;
  let vx = velocity.x, vy = velocity.y, vz = velocity.z;
  let turn = spin;
  const end = Math.sign(goalZ);
  for (let i = 0; i < 1800; i += 1) {
    const previousX = x, previousY = y, previousZ = z;
    const inAir = y > BALL_RADIUS + .012 || vy > .1;
    const curve = inAir ? .29 : .065;
    const oldVx = vx;
    const effectiveTurn = turn + knuckleWobble(type, i * dt);
    vx += effectiveTurn * vz * curve * dt;
    vz -= effectiveTurn * oldVx * curve * dt;
    const damping = Math.exp(-(inAir ? .10 : .80) * dt);
    vx *= damping;
    vz *= damping;
    x += vx * dt;
    z += vz * dt;
    turn *= Math.exp(-(inAir ? .30 : 1.8) * dt);
    vy += (-gravity + (inAir ? verticalAirAcceleration(type, Math.hypot(vx, vz)) : 0)) * dt;
    y += vy * dt;
    if (y < BALL_RADIUS) {
      y = BALL_RADIUS;
      if (vy < -.7) { vy = -vy * GRASS_RESTITUTION; vx *= .94; vz *= .94; }
      else vy = 0;
    }
    if ((previousZ - goalZ) * end < 0 && (z - goalZ) * end >= 0) {
      const t = (goalZ - previousZ) / (z - previousZ);
      return { x: THREE.MathUtils.lerp(previousX, x, t), y: THREE.MathUtils.lerp(previousY, y, t), time: (i + t) * dt };
    }
    if (Math.hypot(vx, vz) < .05) return null;
  }
  return null;
}

export function assistedKickParameters(position, playerVelocity, intended, power, type = 'shot', preferredFoot = null, options = {}) {
  const aim = shotAim(position, intended, options.goalEnd);
  const { end, goalZ, dz, approach, safeMouth, foot: naturalFoot } = aim;
  const blitzSide = Math.sign(intended?.x || 0) || Math.sign(position.x) || 1;
  const targetX = options.targetX ?? (type === 'blitz' ? blitzSide * (GOAL_HALF_WIDTH - .54) : aim.targetX);
  const dx = targetX - position.x;
  const distance = Math.hypot(dx, dz);
  let foot = preferredFoot || naturalFoot;
  if (type === 'blitz') foot = (Math.sign(targetX || blitzSide) * -Math.sign(goalZ)) > 0 ? 'inside' : 'outside';
  const raw = kickParameters(new THREE.Vector3(dx, 0, dz), power, type, foot);
  const curveScale = Math.min(1, (approach * 1.5) ** 2);
  let spin = options.manualSpin !== undefined
    ? options.manualSpin
    : (type === 'blitz' ? Math.sign(targetX || blitzSide) * -Math.sign(goalZ) * Math.abs(raw.spin) : raw.spin) * curveScale;

  if (options.manualAim) {
    const fkSpeed = 16.5 + 15.5 * THREE.MathUtils.clamp(power, 0, 1);
    const launchAngle = Math.atan2(dx, dz);
    const flightTime = distance / Math.max(8, fkSpeed);
    const desiredY = options.goalHeight ?? (1.1 + 1.8 * power);
    const fkLift = THREE.MathUtils.clamp((desiredY - position.y + .5 * 9.81 * flightTime * flightTime) / flightTime, .4, 15);
    return {
      velocity: new THREE.Vector3(Math.sin(launchAngle) * fkSpeed, fkLift, Math.cos(launchAngle) * fkSpeed),
      spin,
      goalEnd: end,
      targetX,
      foot,
      gravity: 9.81,
    };
  }

  const isLoftedLob = type === 'chip' || type === 'panenka';
  const speed = type === 'panenka'
    ? THREE.MathUtils.clamp(9.2 + power * 2.4, 9.0, 11.8)
    : type === 'chip'
    ? THREE.MathUtils.clamp(distance * .64 + 4.2 + power * 3.2, 9.5, 19.5)
    : Math.max(Math.hypot(raw.velocity.x, raw.velocity.z), distance * .9 + 5);

  const liftLimit = Math.sqrt(2 * 9.81 * Math.max(.05, GOAL_HEIGHT - BALL_RADIUS - .08 - position.y));
  let lift = options.allowMiss || isLoftedLob ? raw.velocity.y : Math.min(raw.velocity.y, liftLimit);
  const profile = options.goalHeight === undefined ? SHOT_PROFILE[type] : { ...(SHOT_PROFILE[type] || {}), goalHeight: options.goalHeight };
  let gravity = 9.81;
  const inheritedX = isLoftedLob ? 0 : (playerVelocity?.x || 0) * .10;
  const inheritedZ = isLoftedLob ? 0 : (playerVelocity?.z || 0) * .10;
  const postClearance = (GOAL_HALF_WIDTH - Math.abs(targetX)) * Math.abs(dz) /
    Math.max(.01, Math.abs(position.x) - Math.abs(targetX));
  const needsCornerRoute = Math.abs(position.x) >= safeMouth && postClearance < .32;
  const waypoint = needsCornerRoute && !options.allowMiss
    ? new THREE.Vector3(Math.sign(position.x) * (GOAL_HALF_WIDTH - 1.3), 0, goalZ - end * 3.2) : null;
  let angle = waypoint ? Math.atan2(waypoint.x - position.x, waypoint.z - position.z) : Math.atan2(dx, dz);
  const velocityAt = (a) => new THREE.Vector3(Math.sin(a) * speed + inheritedX, lift, Math.cos(a) * speed + inheritedZ);
  if (waypoint) return { velocity: velocityAt(angle), spin: 0, goalEnd: end, targetX, waypoint, foot, gravity: 9.81 };
  const initialLift = lift;
  if (profile && Math.abs(dz) <= 3) gravity = 9.81;
  const refine = () => {
    if (profile && Math.abs(dz) > 3) {
      const estimate = predictAtGoal(position, velocityAt(angle), spin, goalZ, gravity, type);
      const time = Math.max(.2, estimate?.time || distance / Math.max(1, speed));
      lift = THREE.MathUtils.clamp((profile.goalHeight - position.y + .5 * gravity * time * time) / time, .1, 20);
    }
    for (let i = 0; i < 9; i += 1) {
      const predicted = predictAtGoal(position, velocityAt(angle), spin, goalZ, gravity, type);
      if (!predicted) break;
      const error = targetX - predicted.x;
      const shiftedAngle = Math.abs(error) >= .015
        ? predictAtGoal(position, velocityAt(angle + .002), spin, goalZ, gravity, type) : null;
      const shiftedLift = profile && Math.abs(dz) > 3 && predicted.time > .2
        ? predictAtGoal(position, velocityAt(angle).clone().setY(lift + .05), spin, goalZ, gravity, type) : null;
      if (shiftedAngle) {
        const derivative = (shiftedAngle.x - predicted.x) / .002;
        if (Math.abs(derivative) > .001) angle += THREE.MathUtils.clamp(error / derivative, -.25, .25);
      }
      if (shiftedLift) {
        const derivativeY = (shiftedLift.y - predicted.y) / .05;
        if (Math.abs(derivativeY) > .01) lift = THREE.MathUtils.clamp(lift + (profile.goalHeight - predicted.y) / derivativeY, .1, 20);
      }
    }
    return predictAtGoal(position, velocityAt(angle), spin, goalZ, gravity, type);
  };
  let predicted = refine();
  for (let attempt = 0; attempt < 3 && (!predicted || Math.abs(predicted.x - targetX) > .35 ||
      (options.allowMiss ? Math.abs(predicted.y - profile.goalHeight) > .4 : predicted.y > GOAL_HEIGHT - BALL_RADIUS - .08)); attempt += 1) {
    spin *= .5;
    angle = Math.atan2(dx, dz);
    lift = initialLift;
    predicted = refine();
  }
  return { velocity: velocityAt(angle), spin, goalEnd: end, targetX, foot, gravity };
}

function sweepCircle(startA, startB, endA, endB, centerA, centerB, radius) {
  const a = startA - centerA;
  const b = startB - centerB;
  const da = endA - startA;
  const db = endB - startB;
  const length2 = da * da + db * db;
  if (length2 < 1e-12) return null;
  const c = a * a + b * b - radius * radius;
  let t;
  if (c <= 0) {
    if (a * da + b * db >= 0) return null;
    t = 0;
  } else {
    const ab = a * da + b * db;
    const discriminant = ab * ab - length2 * c;
    if (discriminant < 0) return null;
    t = (-ab - Math.sqrt(discriminant)) / length2;
    if (t < 0 || t > 1) return null;
  }
  let na = a + da * t;
  let nb = b + db * t;
  const length = Math.hypot(na, nb);
  if (length < 1e-8) return null;
  na /= length;
  nb /= length;
  return { t, na, nb };
}

function sweepRectangle(start, end, axis, plane, bounds) {
  const oldDistance = start[axis] - plane;
  const newDistance = end[axis] - plane;
  const change = newDistance - oldDistance;
  let surface;
  let normalSign;
  if (change > 0 && oldDistance <= -BALL_RADIUS && newDistance > -BALL_RADIUS) {
    surface = plane - BALL_RADIUS;
    normalSign = -1;
  } else if (change < 0 && oldDistance >= BALL_RADIUS && newDistance < BALL_RADIUS) {
    surface = plane + BALL_RADIUS;
    normalSign = 1;
  } else if (oldDistance > -BALL_RADIUS && oldDistance < BALL_RADIUS &&
      ((oldDistance <= 0 && change > 0) || (oldDistance >= 0 && change < 0))) {
    surface = start[axis];
    normalSign = oldDistance <= 0 ? -1 : 1;
  } else {
    return null;
  }
  const t = (surface - start[axis]) / change;
  const center = start.clone().lerp(end, t);
  for (const [dimension, [min, max]] of Object.entries(bounds)) {
    if (center[dimension] < min - BALL_RADIUS || center[dimension] > max + BALL_RADIUS) return null;
  }
  const normal = new THREE.Vector3();
  normal[axis] = normalSign;
  center[axis] = plane + normalSign * BALL_RADIUS;
  const point = center.clone();
  point[axis] = plane;
  return { t, center, point, normal };
}

export class Ball {
  constructor(scene) {
    this.radius = BALL_RADIUS;
    this.position = new THREE.Vector3(...START_BALL);
    this.previousPosition = this.position.clone();
    this.velocity = new THREE.Vector3();
    this.spin = 0;
    this.flightType = null;
    this.flightGravity = 9.81;
    this.flightAge = 0;
    this.strikeFoot = null;
    this.recentBounce = Infinity;
    this.assistedGoal = 0;
    this.assistedTargetX = null;
    this.assistWaypoint = null;
    this.assistCorner = false;
    this.kickCooldown = 0;
    this.receiveCooldown = 0;
    this.receivingTime = 0;
    this.dummyBypass = false;
    this.scored = false;
    this.scoredEnd = 0;
    this.outOfPlay = false;
    this.outInfo = null;
    this.matchMode = false;
    this.wasControlled = true;
    this.netImpact = null;
    this.netHits = 0;
    this.boardHits = 0;
    this.stadiumHits = 0;
    this.frameHits = 0;
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(BALL_RADIUS, 32, 24), new THREE.MeshStandardMaterial({ map: makeBallTexture(), roughness: .72 }));
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    scene.add(this.mesh);
    this.shadow = new THREE.Mesh(new THREE.CircleGeometry(BALL_RADIUS * 1.25, 24), new THREE.MeshBasicMaterial({ color: 0x071a0a, transparent: true, opacity: .3, depthWrite: false }));
    this.shadow.rotation.x = -Math.PI / 2;
    this.shadow.position.y = .012;
    scene.add(this.shadow);
    this.syncMesh();
  }

  distanceFrom(player) {
    return Math.hypot(this.position.x - player.position.x, this.position.z - player.position.z);
  }

  canKick(player, maxHeight = .65, maxDistance = 1.6) {
    return !this.scored && this.distanceFrom(player) < maxDistance && this.position.y < maxHeight && this.kickCooldown <= 0;
  }

  kick(player, { power = .6, direction = player.direction, type = 'shot', assist = true, foot = null, target = null, shotOptions = {}, firstTouch = false }) {
    const aerial = ['volley', 'half_volley', 'bicycle', 'header', 'diving_header'].includes(type);
    const lowVolley = firstTouch && ['pass', 'short_pass', 'driven_pass', 'through', 'lob_pass', 'lob_through'].includes(type);
    if (!this.canKick(player, aerial ? 2.3 : lowVolley ? .72 : .65, aerial ? 1.85 : 1.6)) return false;
    const assisted = assist && SHOT_TYPES.has(type);
    const kick = assisted
      ? assistedKickParameters(this.position, player.velocity, direction, power, type, foot, shotOptions)
      : target ? targetedKickParameters(this.position, target, type, power)
      : kickParameters(direction, power, type, foot || 'inside');
    this.velocity.copy(kick.velocity);
    if (!assisted && !target && player.velocity) this.velocity.addScaledVector(player.velocity, .10);
    this.assistedGoal = assisted ? kick.goalEnd : 0;
    this.assistedTargetX = assisted ? kick.targetX : null;
    this.assistWaypoint = kick.waypoint || null;
    this.assistCorner = Boolean(kick.waypoint);
    this.spin = kick.spin;
    this.strikeFoot = kick.foot || foot || null;
    this.flightType = type;
    this.flightAge = 0;
    this.flightGravity = kick.gravity || 9.81;
    this.kickCooldown = ['pass', 'driven_pass', 'through', 'short_pass', 'lob_pass', 'lob_through'].includes(type) ? .08
      : ['cross', 'corner_cross', 'practice_cross'].includes(type) ? .22 : .8;
    this.recentBounce = Infinity;
    this.receiveCooldown = 0;
    this.receivingTime = 0;
    this.dummyBypass = false;
    this.scored = false;
    this.scoredEnd = 0;
    this.outOfPlay = false;
    this.outInfo = null;
    this.wasControlled = false;
    return true;
  }

  launchPracticeFeed(player, lower = false) {
    const forward = player.direction.clone().setY(0).normalize();
    this.position.copy(player.position).addScaledVector(forward, lower ? 3.8 : 4.8);
    this.position.y = lower ? 1.95 : 2.55;
    this.velocity.copy(forward).multiplyScalar(lower ? -3.5 : -4.3);
    this.velocity.y = lower ? 3 : 3.5;
    this.spin = 0;
    this.flightType = 'training_cross';
    this.flightGravity = 9.81;
    this.flightAge = 0;
    this.recentBounce = Infinity;
    this.kickCooldown = 0;
    this.receiveCooldown = 0;
    this.receivingTime = 0;
    this.dummyBypass = false;
    this.assistedGoal = 0;
    this.assistedTargetX = null;
    this.assistWaypoint = null;
    this.assistCorner = false;
    this.scored = false;
    this.outOfPlay = false;
    this.outInfo = null;
    this.wasControlled = false;
    this.syncMesh();
  }

  dribbleTouch(player, direction, power = .55, lateral = 0) {
    if (!this.canKick(player, .55, .95)) return false;
    const flat = new THREE.Vector3(direction?.x || 0, 0, direction?.z || 0);
    if (flat.lengthSq() < .001) flat.set(0, 0, -1);
    flat.normalize();
    const right = new THREE.Vector3(-flat.z, 0, flat.x);
    const aim = flat.clone().addScaledVector(right, lateral).normalize();
    const speed = 3.2 + 5.4 * THREE.MathUtils.clamp(power, 0, 1);
    this.velocity.copy(aim).multiplyScalar(speed + (player.speed || 0) * .35);
    this.velocity.y = .05;
    this.spin = lateral * .35;
    this.flightType = null;
    this.flightGravity = 9.81;
    this.flightAge = 0;
    this.kickCooldown = .12;
    this.receiveCooldown = 0;
    this.receivingTime = 0;
    this.dummyBypass = false;
    this.wasControlled = true;
    this.assistedGoal = 0;
    this.assistCorner = false;
    this.assistWaypoint = null;
    return true;
  }

  controlNearFoot(dt, player, controlDirection, footTarget = null) {
    if ((!controlDirection && !footTarget) || this.kickCooldown > 0 || this.dummyBypass || this.scored ||
        this.distanceFrom(player) > (footTarget ? 2.1 : 1.65) || this.position.y > BALL_RADIUS + .20) return false;
    if (!this.wasControlled && (this.flightType || Math.hypot(this.velocity.x, this.velocity.z) > 4)) return false;
    const direction = new THREE.Vector3(controlDirection?.x || 0, 0, controlDirection?.z || 0);
    if (!footTarget && direction.lengthSq() < .001) return false;
    if (!this.wasControlled && Math.hypot(this.velocity.x, this.velocity.z) > 11) return false;
    direction.normalize();

    const moveRatio = THREE.MathUtils.clamp((player.speed || 0) / 7.2, 0, 1);
    const isSprinting = (player.speed || 0) > 5.8 && !player.shielding;
    const stridePulse = !footTarget && moveRatio > .18
      ? Math.max(0, Math.sin(player.phase || 0)) * ((isSprinting ? .28 : .13) * moveRatio) : 0;
    const lateralSway = !footTarget && moveRatio > .18
      ? Math.cos(player.phase || 0) * (.045 * moveRatio) : 0;

    const leadDist = (player.shielding ? .74 : .96) + stridePulse;
    const sideOffset = (player.shielding ? .18 : .25) - lateralSway;
    const targetX = footTarget?.x ?? player.position.x + direction.x * leadDist - direction.z * sideOffset;
    const targetZ = footTarget?.z ?? player.position.z + direction.z * leadDist + direction.x * sideOffset;
    const response = 1 - Math.exp(-48 * dt);
    const delta = new THREE.Vector3((targetX - this.position.x) * response, 0, (targetZ - this.position.z) * response);
    const maxSpeed = this.receivingTime > 0 ? Math.max(3.5, (player.speed || 0) + 1) : 16;
    const maxStep = maxSpeed * dt;
    if (delta.length() > maxStep) delta.setLength(maxStep);
    this.position.x += delta.x;
    this.position.z += delta.z;
    this.velocity.x = delta.x / dt;
    this.velocity.z = delta.z / dt;
    this.wasControlled = true;
    return true;
  }

  releaseSkill(player, direction, speed, lift = 0) {
    if (!this.canKick(player)) return false;
    const flat = new THREE.Vector3(direction.x, 0, direction.z).normalize();
    this.velocity.set(flat.x * speed, lift, flat.z * speed);
    this.spin = 0;
    this.flightType = null;
    this.flightGravity = 9.81;
    this.flightAge = 0;
    this.kickCooldown = .55;
    this.receiveCooldown = 0;
    this.receivingTime = 0;
    this.dummyBypass = false;
    this.wasControlled = false;
    this.assistedGoal = 0;
    this.assistCorner = false;
    this.assistWaypoint = null;
    return true;
  }

  receive(player, mode = 'control') {
    if (this.scored || this.wasControlled || this.receiveCooldown > 0 || this.dummyBypass ||
        this.distanceFrom(player) > 1.5 || this.position.y > .65) return false;
    const dx = this.position.x - player.position.x;
    const dz = this.position.z - player.position.z;
    if (dx * this.velocity.x + dz * this.velocity.z >= -.2) return false;
    if (mode === 'dummy') {
      this.kickCooldown = Math.max(this.kickCooldown, .75);
      this.receiveCooldown = .9;
      this.dummyBypass = true;
    } else {
      this.velocity.multiplyScalar(.22);
      this.velocity.y = Math.min(0, this.velocity.y);
      this.kickCooldown = 0;
      this.receivingTime = .35;
      this.wasControlled = true;
    }
    this.assistedGoal = 0;
    this.assistCorner = false;
    this.assistWaypoint = null;
    this.flightType = null;
    this.flightGravity = 9.81;
    return true;
  }

  guideCornerShot(dt) {
    if (!this.assistCorner || this.scored || !this.assistedGoal) return;
    const end = this.assistedGoal;
    const goalZ = end * -GOAL_Z;
    let target = this.assistWaypoint;
    let distance = target ? Math.hypot(target.x - this.position.x, target.z - this.position.z) : 0;
    if (target && distance < 1) {
      this.assistWaypoint = null;
      target = null;
    }
    if (!target) target = new THREE.Vector3(this.assistedTargetX, 0, goalZ + end * .35);
    const desired = Math.atan2(target.x - this.position.x, target.z - this.position.z);
    const current = Math.atan2(this.velocity.x, this.velocity.z);
    const difference = Math.atan2(Math.sin(desired - current), Math.cos(desired - current));
    const angle = current + difference * (1 - Math.exp(-16 * dt));
    let speed = Math.hypot(this.velocity.x, this.velocity.z);
    if (this.assistWaypoint) speed = Math.min(speed, Math.max(10, distance * 4));
    else speed = Math.max(speed, 10);
    this.velocity.x = Math.sin(angle) * speed;
    this.velocity.z = Math.cos(angle) * speed;
  }

  update(dt, player, controlDirection = null, footTarget = null) {
    this.netImpact = null;
    this.kickCooldown = Math.max(0, this.kickCooldown - dt);
    this.receiveCooldown = Math.max(0, (this.receiveCooldown || 0) - dt);
    this.receivingTime = Math.max(0, (this.receivingTime || 0) - dt);
    if (this.dummyBypass) {
      const dx = this.position.x - player.position.x;
      const dz = this.position.z - player.position.z;
      if (Math.hypot(dx, dz) > 2 || dx * this.velocity.x + dz * this.velocity.z >= 0) this.dummyBypass = false;
    }
    this.guideCornerShot(dt);
    const previous = this.position.clone();
    if (!this.previousPosition) this.previousPosition = previous.clone();
    else this.previousPosition.copy(previous);
    const controlled = this.controlNearFoot(dt, player, controlDirection, footTarget);
    const inAir = this.position.y > BALL_RADIUS + .012 || this.velocity.y > .1;

    if (!controlled) {
      const curveForce = inAir ? .29 : .065;
      const oldVx = this.velocity.x;
      const turn = this.spin + knuckleWobble(this.flightType, this.flightAge || 0);
      this.velocity.x += turn * this.velocity.z * curveForce * dt;
      this.velocity.z -= turn * oldVx * curveForce * dt;
      const settlingAtFoot = this.wasControlled && this.kickCooldown === 0 && this.distanceFrom(player) < 1.5 && player.speed < .5;
      let damping;
      if (!inAir && !settlingAtFoot && GROUND_PASS_TYPES.has(this.flightType)) {
        const speed = Math.hypot(this.velocity.x, this.velocity.z);
        damping = speed > 0 ? Math.max(0, 1 - GROUND_PASS_DECELERATION * dt / speed) : 0;
      } else damping = Math.exp(-(settlingAtFoot ? 12 : inAir ? .10 : .80) * dt);
      this.velocity.x *= damping;
      this.velocity.z *= damping;
      this.position.x += this.velocity.x * dt;
      this.position.z += this.velocity.z * dt;
    }
    this.spin *= Math.exp(-(inAir ? .30 : 1.8) * dt);
    this.flightAge = (this.flightAge || 0) + dt;
    this.recentBounce = (this.recentBounce ?? Infinity) + dt;
    const airLift = !this.scored && inAir ? verticalAirAcceleration(this.flightType, Math.hypot(this.velocity.x, this.velocity.z)) : 0;
    this.velocity.y += (-(this.scored ? 9.81 : this.flightGravity || 9.81) + airLift) * dt;
    this.position.y += this.velocity.y * dt;
    if (this.position.y < BALL_RADIUS) {
      if (previous.y > BALL_RADIUS + .015 && this.velocity.y < -.7) this.recentBounce = 0;
      this.position.y = BALL_RADIUS;
      if (this.velocity.y < -.7) {
        const bounceRestitution = (this.flightType === 'chip' || this.flightType === 'panenka') ? .34 : GRASS_RESTITUTION;
        const rollFriction = (this.flightType === 'chip' || this.flightType === 'panenka') ? .76 : .94;
        this.velocity.y = -this.velocity.y * bounceRestitution;
        this.velocity.x *= rollFriction; this.velocity.z *= rollFriction;
      } else this.velocity.y = 0;
      if (Math.abs(this.velocity.x) < .012) this.velocity.x = 0;
      if (Math.abs(this.velocity.z) < .012) this.velocity.z = 0;
    }

    this.collideWithGoalFrame(previous, dt);
    let event = null;
    for (const end of [-1, 1]) {
      const front = -end * GOAL_Z;
      const before = (previous.z - front) * end;
      const after = (this.position.z - front) * end;
      const crossing = before < 0 && after >= 0 ? -before / (after - before) : null;
      if (!this.scored && crossing !== null &&
          Math.abs(THREE.MathUtils.lerp(previous.x, this.position.x, crossing)) < GOAL_HALF_WIDTH - BALL_RADIUS &&
          THREE.MathUtils.lerp(previous.y, this.position.y, crossing) < GOAL_HEIGHT - BALL_RADIUS) {
        this.scored = true;
        this.scoredEnd = end;
        this.wasControlled = false;
        event = 'goal';
      }
      this.collideWithNet(previous, end, dt);
    }
    this.collideWithBoards(previous, dt);
    this.collideWithStadium();

    if (this.scored) this.containScoredBall();
    const halfW = FIELD_WIDTH / 2;   // 34.0
    const halfL = FIELD_LENGTH / 2;  // 52.5
    if (!this.scored && !this.outOfPlay) {
      if (this.matchMode) {
        // Real pitch touchline & goal line out-of-bounds in 7v7 match
        if (Math.abs(this.position.z) > halfL + BALL_RADIUS) {
          this.outOfPlay = true;
          this.outInfo = {
            kind: 'endline',
            end: Math.sign(this.position.z),
            x: THREE.MathUtils.clamp(this.position.x, -halfW, halfW),
            z: Math.sign(this.position.z) * halfL,
          };
          event = 'out';
        } else if (Math.abs(this.position.x) > halfW + BALL_RADIUS) {
          this.outOfPlay = true;
          this.outInfo = {
            kind: 'touchline',
            side: Math.sign(this.position.x),
            x: Math.sign(this.position.x) * halfW,
            z: THREE.MathUtils.clamp(this.position.z, -halfL + .8, halfL - .8),
          };
          event = 'out';
        }
      } else if (Math.abs(this.position.x) > 35.2 || Math.abs(this.position.z) > 56.7) {
        this.outOfPlay = true;
        event = 'out';
      }
    }
    this.syncMesh(dt);
    return event;
  }

  collideWithGoalFrame(previous, dt) {
    const radius = BALL_RADIUS + POST_RADIUS;
    const candidates = [];
    for (const end of [-1, 1]) {
      const front = -end * GOAL_Z;
      for (const x of [-GOAL_HALF_WIDTH, GOAL_HALF_WIDTH]) {
        const hit = sweepCircle(previous.x, previous.z, this.position.x, this.position.z, x, front, radius);
        if (hit) {
          const y = THREE.MathUtils.lerp(previous.y, this.position.y, hit.t);
          if (y >= -BALL_RADIUS && y <= GOAL_HEIGHT + BALL_RADIUS) {
            candidates.push({ t: hit.t, normal: new THREE.Vector3(hit.na, 0, hit.nb) });
          }
        }
      }
      const bar = sweepCircle(previous.y, previous.z, this.position.y, this.position.z, GOAL_HEIGHT, front, radius);
      if (bar) {
        const x = THREE.MathUtils.lerp(previous.x, this.position.x, bar.t);
        if (Math.abs(x) <= GOAL_HALF_WIDTH + BALL_RADIUS) {
          candidates.push({ t: bar.t, normal: new THREE.Vector3(0, bar.na, bar.nb) });
        }
      }
    }
    if (!candidates.length) return;
    candidates.sort((a, b) => a.t - b.t);
    const hit = candidates[0];
    const inwardSpeed = this.velocity.dot(hit.normal);
    if (inwardSpeed >= 0) return;
    const end = this.position.clone();
    this.position.lerpVectors(previous, end, hit.t).addScaledVector(hit.normal, .001);
    this.velocity.addScaledVector(hit.normal, -1.68 * inwardSpeed);
    this.position.addScaledVector(this.velocity, dt * (1 - hit.t));
    this.frameHits = (this.frameHits || 0) + 1;
  }

  reportNetHit(point, normal, speed, end) {
    const impact = { point, normal, speed, end };
    if (!this.netImpact || speed > this.netImpact.speed) this.netImpact = impact;
    this.netHits = (this.netHits || 0) + 1;
  }

  collideWithNet(previous, end, dt) {
    const front = -end * GOAL_Z;
    const back = front + end * GOAL_DEPTH;
    const zBounds = [Math.min(front, back), Math.max(front, back)];
    const planes = [
      { axis: 'z', plane: back, bounds: { x: [-GOAL_HALF_WIDTH, GOAL_HALF_WIDTH], y: [0, GOAL_HEIGHT] } },
      { axis: 'x', plane: -GOAL_HALF_WIDTH, bounds: { z: zBounds, y: [0, GOAL_HEIGHT] } },
      { axis: 'x', plane: GOAL_HALF_WIDTH, bounds: { z: zBounds, y: [0, GOAL_HEIGHT] } },
      { axis: 'y', plane: GOAL_HEIGHT, bounds: { z: zBounds, x: [-GOAL_HALF_WIDTH, GOAL_HALF_WIDTH] } },
    ];
    let start = previous.clone();
    let target = this.position.clone();
    let remaining = dt;
    for (let iteration = 0; iteration < 4; iteration += 1) {
      const hits = planes
        .map(({ axis, plane, bounds }) => sweepRectangle(start, target, axis, plane, bounds))
        .filter((hit) => hit && this.velocity.dot(hit.normal) < -1e-8)
        .sort((a, b) => a.t - b.t);
      if (!hits.length) break;
      const hit = hits[0];
      const incoming = this.velocity.dot(hit.normal);
      this.velocity.addScaledVector(hit.normal, -incoming).multiplyScalar(.8);
      this.velocity.addScaledVector(hit.normal, -incoming * .28);
      this.reportNetHit(hit.point, hit.normal.clone().negate(), -incoming, end);
      remaining *= 1 - hit.t;
      start = hit.center.clone().addScaledVector(hit.normal, .00001);
      target = start.clone().addScaledVector(this.velocity, remaining);
    }
    this.position.copy(target);
  }

  containScoredBall() {
    const end = this.scoredEnd;
    const front = -end * GOAL_Z;
    const backLimit = GOAL_DEPTH - BALL_RADIUS;
    const sideLimit = GOAL_HALF_WIDTH - BALL_RADIUS;
    const roofLimit = GOAL_HEIGHT - BALL_RADIUS;
    const depth = (this.position.z - front) * end;
    if (depth < BALL_RADIUS && Math.abs(this.velocity.z) < 2.2) {
      this.position.z = front + end * BALL_RADIUS;
      if (this.velocity.z * end < 0) this.velocity.z *= -.18;
    } else if (depth > backLimit) {
      this.position.z = front + end * backLimit;
      const speed = this.velocity.z * end;
      if (speed > 0) {
        this.velocity.z = -end * speed * .36;
        this.reportNetHit(new THREE.Vector3(this.position.x, this.position.y, front + end * GOAL_DEPTH), new THREE.Vector3(0, 0, end), speed, end);
      }
    }
    const side = Math.sign(this.position.x);
    if (Math.abs(this.position.x) > sideLimit && depth > 0) {
      this.position.x = side * sideLimit;
      const speed = this.velocity.x * side;
      if (speed > 0) {
        this.velocity.x = -side * speed * .32;
        this.reportNetHit(new THREE.Vector3(side * GOAL_HALF_WIDTH, this.position.y, this.position.z), new THREE.Vector3(side, 0, 0), speed, end);
      }
    }
    if (this.position.y > roofLimit && depth > 0) {
      this.position.y = roofLimit;
      if (this.velocity.y > 0) {
        const speed = this.velocity.y;
        this.velocity.y = -speed * .32;
        this.reportNetHit(new THREE.Vector3(this.position.x, GOAL_HEIGHT, this.position.z), new THREE.Vector3(0, 1, 0), speed, end);
      }
    }
  }

  collideWithBoards(previous, dt) {
    const planes = [];
    for (const side of [-1, 1]) {
      planes.push({ axis: 'x', plane: side * BOARD_X, bounds: { z: [-BOARD_Z, BOARD_Z], y: [BOARD_BOTTOM, BOARD_TOP] } });
      planes.push({ axis: 'z', plane: side * BOARD_Z, bounds: { x: [-40, 40], y: [BOARD_BOTTOM, BOARD_TOP] } });
    }
    let start = previous.clone();
    let target = this.position.clone();
    let remaining = dt;
    for (let iteration = 0; iteration < 3; iteration += 1) {
      const hits = planes
        .map(({ axis, plane, bounds }) => sweepRectangle(start, target, axis, plane, bounds))
        .filter((hit) => hit && this.velocity.dot(hit.normal) < -1e-8)
        .sort((a, b) => a.t - b.t);
      if (!hits.length) break;
      const hit = hits[0];
      const incoming = this.velocity.dot(hit.normal);
      this.velocity.addScaledVector(hit.normal, -1.55 * incoming);
      this.boardHits = (this.boardHits || 0) + 1;
      remaining *= 1 - hit.t;
      start = hit.center.clone().addScaledVector(hit.normal, .00001);
      target = start.clone().addScaledVector(this.velocity, remaining);
    }
    this.position.copy(target);
  }

  collideWithStadium() {
    for (const [axis, wall] of [['x', STADIUM_X], ['z', STADIUM_Z]]) {
      const limit = wall - BALL_RADIUS;
      if (Math.abs(this.position[axis]) <= limit) continue;
      const side = Math.sign(this.position[axis]);
      this.position[axis] = side * limit;
      if (this.velocity[axis] * side > 0) this.velocity[axis] *= -.45;
      this.stadiumHits = (this.stadiumHits || 0) + 1;
    }
    const roofLimit = STADIUM_TOP - BALL_RADIUS;
    if (this.position.y > roofLimit) {
      this.position.y = roofLimit;
      if (this.velocity.y > 0) this.velocity.y *= -.45;
      this.stadiumHits = (this.stadiumHits || 0) + 1;
    }
  }

  syncMesh(dt = 0) {
    this.mesh.position.copy(this.position);
    const rollingSpeed = Math.hypot(this.velocity.x, this.velocity.z);
    if (rollingSpeed > .01 && dt) {
      const axis = new THREE.Vector3(this.velocity.z, 0, -this.velocity.x).normalize();
      const spinSign = (this.flightType === 'chip' || this.flightType === 'panenka') && this.position.y > BALL_RADIUS + .05 ? -1.4 : 1;
      const rotation = new THREE.Quaternion().setFromAxisAngle(axis, spinSign * rollingSpeed * dt / BALL_RADIUS);
      this.mesh.quaternion.premultiply(rotation);
    }
    this.shadow.position.x = this.position.x;
    this.shadow.position.z = this.position.z;
    const height = this.position.y - BALL_RADIUS;
    this.shadow.scale.setScalar(1 + Math.min(height * .25, .8));
    this.shadow.material.opacity = .28 * Math.exp(-height * .8);
  }

  reset() {
    this.position.set(...START_BALL);
    if (this.previousPosition) this.previousPosition.copy(this.position);
    this.velocity.set(0, 0, 0);
    this.spin = 0;
    this.flightType = null;
    this.flightGravity = 9.81;
    this.flightAge = 0;
    this.strikeFoot = null;
    this.recentBounce = Infinity;
    this.assistedGoal = 0;
    this.assistedTargetX = null;
    this.assistWaypoint = null;
    this.assistCorner = false;
    this.kickCooldown = 0;
    this.receiveCooldown = 0;
    this.receivingTime = 0;
    this.dummyBypass = false;
    this.scored = false;
    this.scoredEnd = 0;
    this.outOfPlay = false;
    this.outInfo = null;
    this.wasControlled = true;
    this.netImpact = null;
    this.netHits = 0;
    this.boardHits = 0;
    this.stadiumHits = 0;
    this.frameHits = 0;
    this.mesh.quaternion.identity();
    this.syncMesh();
  }
}