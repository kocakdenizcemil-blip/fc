import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkeleton } from 'three/addons/utils/SkeletonUtils.js';
import { makeBackNumberTexture } from './textures.js';

export const PLAYER_START = Object.freeze([0, 0, -34.4]);
export const PLAYER_RIG_OFFSET_Z = -.38;
export const KICK_ANIMATION_SPEED = 1.1;
export const KICK_CONTACT_DELAY = .37;
export const PASS_CONTACT_DELAY = .18;
export const KICK_DURATION = .65;

let sharedPlayerAsset;
function loadPlayerAsset() {
  if (!sharedPlayerAsset) {
    sharedPlayerAsset = new Promise((resolve, reject) => new GLTFLoader().load('/assets/grf_player.glb', resolve, undefined, reject));
  }
  return sharedPlayerAsset;
}

function makeMesh(geometry, material, parent, x, y, z) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function smoothAngle(current, target, t) {
  const difference = Math.atan2(Math.sin(target - current), Math.cos(target - current));
  return current + difference * t;
}

function makeStopClip(passClip) {
  const times = [0, .12, .23, .35, .46];
  const sourceTimes = [.08, .28, .40, .25, .05];
  const tracks = passClip.tracks.map((track) => {
    const interpolant = track.createInterpolant();
    const values = sourceTimes.flatMap((time) => Array.from(interpolant.evaluate(time)));
    return new track.constructor(track.name, times, values, track.getInterpolation());
  });
  return new THREE.AnimationClip('stop', .46, tracks);
}

export function makeFreeKickClip(passClip) {
  const contact = KICK_CONTACT_DELAY * KICK_ANIMATION_SPEED;
  const follow = [
    { time: .49, source: contact, lift: .27 },
    { time: .56, source: contact, lift: .44 },
    { time: .64, source: .52, lift: .18 },
    { time: .72, source: .72, lift: 0 },
  ];
  const axis = new THREE.Vector3(0, 0, 1);
  const tracks = passClip.tracks.map((track) => {
    const interpolant = track.createInterpolant();
    const before = Array.from(track.times).filter(time => time < contact - .0001);
    const samples = [...before.map(time => ({ time, source: time, lift: 0 })),
      { time: contact, source: contact, lift: 0 }, ...follow];
    const values = samples.flatMap(({ source, lift }) => {
      const value = Array.from(interpolant.evaluate(source));
      if (lift && track.name === 'right_thigh.quaternion') {
        new THREE.Quaternion().fromArray(value)
          .multiply(new THREE.Quaternion().setFromAxisAngle(axis, lift)).normalize().toArray(value);
      } else if (lift && track.name === 'right_knee.quaternion') {
        new THREE.Quaternion().fromArray(value)
          .multiply(new THREE.Quaternion().setFromAxisAngle(axis, lift * .25)).normalize().toArray(value);
      }
      return value;
    });
    return new track.constructor(track.name, samples.map(sample => sample.time), values, track.getInterpolation());
  });
  return new THREE.AnimationClip('free_kick', .72, tracks);
}

function makeKitTexture(style = 'own', number = 10) {
  const canvas = document.createElement('canvas');
  const size = 512;
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const shirt = style === 'opponent' ? '#a5e83f' : style === 'home_keeper' ? '#efac36'
    : style === 'away_keeper' ? '#40a6c0' : '#e7f0e4';
  ctx.fillStyle = shirt;
  ctx.fillRect(0, 0, size, size);
  if (style === 'opponent') {
    ctx.fillStyle = '#e5f1da';
    for (let i = 0; i < 16; i++) ctx.fillRect(i * size / 16 + 9, 0, 7, size * .26);
  }
  const rect = (x0, y0, x1, y1) => ctx.fillRect(x0 * size, y0 * size, (x1 - x0) * size, (y1 - y0) * size);
  ctx.fillStyle = '#173c31';
  rect(.09, .405, .41, .6);
  rect(.59, .405, .91, .6);
  ctx.fillStyle = shirt;
  rect(0, .57, .545, .76);
  ctx.fillStyle = '#1c543d';
  rect(0, .57, .545, .588);
  ctx.beginPath();
  ctx.moveTo(.20 * size, 0);
  ctx.lineTo(.30 * size, 0);
  ctx.lineTo(.25 * size, .055 * size);
  ctx.closePath();
  ctx.fill();
  rect(.7, 0, .8, .02);
  ctx.fillStyle = '#204532';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `800 ${size * .18}px sans-serif`;
  ctx.fillText(String(number), size * .765, size * .23);
  const texture = new THREE.CanvasTexture(canvas);
  texture.flipY = false;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

export class Player {
  constructor(scene, options = {}) {
    this.teamStyle = options.style || 'own';
    this.jerseyNumber = options.number || 10;
    this.isGoalkeeper = Boolean(options.goalkeeper);
    this.group = new THREE.Group();
    this.position = this.group.position;
    this.velocity = new THREE.Vector3();
    this.direction = new THREE.Vector3(0, 0, -1);
    this.speed = 0;
    this.phase = 0;
    this.kickTime = 0;
    this.kickStyle = 'shot';
    this.kickFoot = 'inside';
    this.strikeSide = 'right';
    this.kickAnimation = 'pass';
    this.backpedaling = false;
    this.chargePose = null;
    this.turnBlend = 0;
    this.turnSide = 0;
    this.braking = 0;
    this.strideBob = 0;
    this.stopTime = 0;
    this.dummyTime = 0;
    this.tackleTime = 0;
    this.slideTackleTime = 0;
    this.offBalanceTime = 0;
    this.offBalanceSide = 1;
    this.avoidance = false;
    this.shielding = false;
    this.shieldPressure = 0;
    this.skillPose = null;
    this.poseOverlays = [];
    this.animSeed = (options.number || 10) * 0.6180339887;
    this.animPhaseOffset = (this.animSeed % 1) * Math.PI * 2;
    this.breathPhase = (this.animSeed * 1.37) % (Math.PI * 2);
    this.strideOffset = ((this.animSeed * 2.11) % 1) * .08;
    this.balanceSway = 0;
    this.callForBall = 0;
    this.avoidBall = 0;
    this.scanTime = 0;
    this.postPassRun = 0;
    this.bones = {};
    this.modelReady = false;
    this.isPov = false;
    this.mixer = null;
    this.actions = {};
    this.currentAction = null;
    this.position.set(...PLAYER_START);
    scene.add(this.group);
    this.bodyPivot = new THREE.Group();
    this.bodyPivot.position.y = .92;
    this.bodyAnchor = new THREE.Group();
    this.bodyAnchor.position.y = -.92;
    this.bodyPivot.add(this.bodyAnchor);
    this.group.add(this.bodyPivot);
    this.buildMarker();
    this.buildFallback();
    this.buildPovLegs();
    this.loadRiggedModel();
  }

  buildMarker() {
    this.markers = new THREE.Group();
    const ring = new THREE.Mesh(new THREE.RingGeometry(.40, .445, 48), new THREE.MeshBasicMaterial({ color: 0xc9ff39, transparent: true, opacity: .88, side: THREE.DoubleSide, depthWrite: false }));
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = .028;
    this.markers.add(ring);
    const arrowShape = new THREE.Shape();
    arrowShape.moveTo(0, -.77);
    arrowShape.lineTo(-.105, -.57);
    arrowShape.lineTo(.105, -.57);
    arrowShape.closePath();
    const arrow = new THREE.Mesh(new THREE.ShapeGeometry(arrowShape), new THREE.MeshBasicMaterial({ color: 0xc9ff39, side: THREE.DoubleSide, transparent: true, opacity: .8, depthWrite: false }));
    arrow.rotation.x = Math.PI / 2;
    arrow.position.y = .03;
    this.markers.add(arrow);
    const marker = new THREE.Mesh(new THREE.ConeGeometry(.115, .17, 3), new THREE.MeshBasicMaterial({ color: 0xcaff36 }));
    marker.position.set(0, 2.18, 0);
    marker.rotation.x = Math.PI;
    this.markers.add(marker);
    this.group.add(this.markers);
  }

  buildFallback() {
    const jerseyColor = this.teamStyle === 'opponent' ? 0xa5e83f : this.teamStyle === 'home_keeper' ? 0xefac36
      : this.teamStyle === 'away_keeper' ? 0x40a6c0 : 0xe9eee2;
    const jersey = new THREE.MeshStandardMaterial({ color: jerseyColor, roughness: .92 });
    const jerseyAccent = new THREE.MeshStandardMaterial({ color: 0x1c4d3b, roughness: .84 });
    const shorts = new THREE.MeshStandardMaterial({ color: 0x153f31, roughness: .9 });
    const skin = new THREE.MeshStandardMaterial({ color: 0xa96f51, roughness: .95 });
    const hair = new THREE.MeshStandardMaterial({ color: 0x1e1916, roughness: .98 });
    const socks = new THREE.MeshStandardMaterial({ color: 0xe1e9de, roughness: 1 });
    const boots = new THREE.MeshStandardMaterial({ color: 0x172726, roughness: .7 });
    const trim = new THREE.MeshStandardMaterial({ color: 0xc4f229, roughness: .8 });
    this.fallback = new THREE.Group();
    this.bodyAnchor.add(this.fallback);
    if (this.isGoalkeeper) this.fallback.position.z = PLAYER_RIG_OFFSET_Z;
    this.torso = new THREE.Group();
    this.fallback.add(this.torso);
    const shirt = makeMesh(new THREE.CylinderGeometry(.302, .23, .58, 14), jersey, this.torso, 0, 1.31, 0);
    shirt.scale.z = .68;
    const collar = makeMesh(new THREE.CylinderGeometry(.12, .14, .045, 12), jerseyAccent, this.torso, 0, 1.605, 0);
    collar.scale.z = .8;
    makeMesh(new THREE.CylinderGeometry(.085, .09, .13, 10), skin, this.torso, 0, 1.65, 0);
    const head = makeMesh(new THREE.SphereGeometry(.155, 16, 12), skin, this.torso, 0, 1.84, 0);
    head.scale.set(.88, 1.18, .93);
    const hairTop = makeMesh(new THREE.SphereGeometry(.159, 16, 12, 0, Math.PI * 2, 0, Math.PI * .59), hair, this.torso, 0, 1.905, .005);
    hairTop.scale.set(.92, 1, .95);
    const number = new THREE.Mesh(new THREE.PlaneGeometry(.3, .34), new THREE.MeshBasicMaterial({ map: makeBackNumberTexture(), transparent: true, depthWrite: false, side: THREE.DoubleSide }));
    number.position.set(0, 1.32, .213);
    this.torso.add(number);
    const shortsMesh = makeMesh(new THREE.CylinderGeometry(.237, .25, .28, 14), shorts, this.fallback, 0, .94, 0);
    shortsMesh.scale.z = .72;
    this.legs = [];
    this.shins = [];
    this.arms = [];
    for (const side of [-1, 1]) {
      const leg = new THREE.Group();
      leg.position.set(side * .135, .85, 0);
      this.fallback.add(leg);
      this.legs.push(leg);
      makeMesh(new THREE.CapsuleGeometry(.098, .23, 4, 8), skin, leg, 0, -.19, 0);
      const shortLeg = makeMesh(new THREE.CylinderGeometry(.125, .117, .16, 10), shorts, leg, 0, -.035, 0);
      shortLeg.scale.z = .86;
      const shin = new THREE.Group();
      shin.position.y = -.38;
      leg.add(shin);
      this.shins.push(shin);
      makeMesh(new THREE.CapsuleGeometry(.071, .24, 4, 8), socks, shin, 0, -.18, 0);
      makeMesh(new THREE.CylinderGeometry(.076, .076, .025, 9), jerseyAccent, shin, 0, -.07, 0);
      makeMesh(new THREE.BoxGeometry(.16, .105, .28), boots, shin, 0, -.375, -.075);
      makeMesh(new THREE.BoxGeometry(.15, .025, .11), trim, shin, 0, -.335, -.14);
      const arm = new THREE.Group();
      arm.position.set(side * .31, 1.53, 0);
      this.torso.add(arm);
      this.arms.push(arm);
      makeMesh(new THREE.CapsuleGeometry(.115, .12, 4, 8), jersey, arm, side * .035, -.095, 0);
      makeMesh(new THREE.CapsuleGeometry(.068, .29, 4, 8), skin, arm, side * .055, -.35, 0);
      if (this.isGoalkeeper) makeMesh(new THREE.SphereGeometry(.078, 10, 8),
        new THREE.MeshStandardMaterial({ color: 0xf0f0d7, roughness: .9 }), arm, side * .055, -.57, 0);
    }
  }

  buildPovLegs() {
    this.povLegs = new THREE.Group();
    this.povLegs.visible = false;
    this.povAnkles = [];
    const sock = new THREE.MeshStandardMaterial({ color: 0xe0e8dc, roughness: .95 });
    const boot = new THREE.MeshStandardMaterial({ color: 0x26352c, roughness: .72 });
    const trim = new THREE.MeshStandardMaterial({ color: 0xa7dc31, roughness: .85 });
    for (const side of [-1, 1]) {
      const pivot = new THREE.Group();
      pivot.position.set(side * .17, .84, -.48);
      this.povLegs.add(pivot);
      const calf = new THREE.Mesh(new THREE.CylinderGeometry(.072, .063, .62, 12, 1, true), sock);
      calf.position.y = -.31;
      pivot.add(calf);
      const shoe = new THREE.Group();
      shoe.position.set(0, -.66, -.08);
      pivot.add(shoe);
      const upper = new THREE.Mesh(new THREE.BoxGeometry(.16, .11, .25), boot);
      shoe.add(upper);
      const toe = new THREE.Mesh(new THREE.SphereGeometry(.08, 12, 8), boot);
      toe.scale.set(1, .68, 1);
      toe.position.z = -.125;
      shoe.add(toe);
      const accent = new THREE.Mesh(new THREE.BoxGeometry(.145, .012, .038), trim);
      accent.position.set(0, .062, -.06);
      shoe.add(accent);
      this.povAnkles.push({ pivot, shoe });
    }
    this.group.add(this.povLegs);
  }

  updatePovLegs() {
    if (!this.povLegs?.visible) return;
    const movement = THREE.MathUtils.clamp(this.speed / 6, 0, 1);
    const stride = Math.sin(this.phase) * movement;
    const left = this.povAnkles[0], right = this.povAnkles[1];
    left.pivot.rotation.x = stride * .38;
    right.pivot.rotation.x = -stride * .38;
    left.shoe.rotation.y = -.14 * stride;
    right.shoe.rotation.y = .14 * stride;
    const lean = (this.turnSide || 0) * (this.turnBlend || 0);
    left.shoe.rotation.z = lean * .12;
    right.shoe.rotation.z = lean * .12;
    const activeAnkle = this.strikeSide === 'left' ? left : right;
    const supportAnkle = this.strikeSide === 'left' ? right : left;
    if (this.chargePose && !this.kickTime) {
      activeAnkle.pivot.rotation.x = -.30 - .24 * this.chargePose.progress;
    }
    if (this.kickTime > 0) {
      const t = THREE.MathUtils.clamp(1 - this.kickTime / KICK_DURATION, 0, 1);
      const isScoop = this.kickStyle === 'chip' || this.kickStyle === 'panenka';
      activeAnkle.pivot.rotation.x = -.22 + (isScoop ? .55 : 1.05) * Math.sin(Math.PI * t);
      activeAnkle.shoe.rotation.x = isScoop ? .45 * Math.sin(Math.PI * t) : 0;
      activeAnkle.shoe.rotation.y = (this.kickFoot === 'outside' ? -.24 : .24) * Math.sin(Math.PI * t) * (this.strikeSide === 'left' ? -1 : 1);
      supportAnkle.pivot.rotation.x = -.14 * Math.sin(Math.PI * t);
    } else if (this.skillPose) {
      right.pivot.rotation.x = .65 * Math.sin(Math.PI * this.skillPose.progress);
      left.pivot.rotation.x = -.18 * Math.sin(Math.PI * this.skillPose.progress);
    }
  }

  loadRiggedModel() {
    loadPlayerAsset().then((template) => {
      const gltf = { scene: cloneSkeleton(template.scene), animations: template.animations };
      const materials = {
        kit: new THREE.MeshStandardMaterial({ map: makeKitTexture(this.teamStyle, this.jerseyNumber), roughness: .84 }),
        skin: new THREE.MeshStandardMaterial({ color: [0xb9835f, 0x986546, 0xc99570, 0x7d513d, 0xd1a17c][this.jerseyNumber % 5], roughness: .7 }),
        hair: new THREE.MeshStandardMaterial({ color: [0x241b17, 0x171714, 0x35251b, 0x1b1918, 0x4a3926][this.jerseyNumber % 5], roughness: .9 }),
        boots: new THREE.MeshStandardMaterial({ color: 0x19201d, roughness: .65 }),
      };
      gltf.scene.traverse((object) => {
        if (object.isBone) this.bones[object.name] = object;
        if (!object.isMesh) return;
        object.userData.bodyPart = object.material.name;
        object.material = materials[object.userData.bodyPart] || materials.skin;
        object.castShadow = true;
        object.receiveShadow = true;
        object.frustumCulled = false;
      });
      this.rig = gltf.scene;
      if (this.isGoalkeeper) {
        const gloveMaterial = new THREE.MeshStandardMaterial({ color: 0xe8eee3, roughness: .88 });
        for (const name of ['left_elbow', 'right_elbow']) {
          const glove = new THREE.Mesh(new THREE.SphereGeometry(.075, 10, 8), gloveMaterial);
          glove.scale.set(1, 1.25, .9);
          glove.position.set(0, -.32, 0);
          glove.castShadow = true;
          this.bones[name]?.add(glove);
        }
      }
      this.rig.rotation.y = Math.PI / 2;
      this.rig.position.z = PLAYER_RIG_OFFSET_Z;
      this.rig.visible = true;
      this.bodyAnchor.add(this.rig);
      this.applyPovVisibility();
      this.fallback.visible = false;
      this.mixer = new THREE.AnimationMixer(this.rig);
      for (const clip of gltf.animations) {
        this.actions[clip.name] = this.mixer.clipAction(clip);
      }
      for (const name of ['idle', 'walk', 'sprint']) {
        if (this.actions[name]) {
          this.actions[name].play();
          this.actions[name].setEffectiveWeight(name === 'idle' ? 1 : 0);
        }
      }
      if (this.actions.pass) {
        this.actions.pass.setLoop(THREE.LoopOnce, 1);
        this.actions.pass.clampWhenFinished = true;
        this.actions.pass.setEffectiveTimeScale(KICK_ANIMATION_SPEED);
        const passClip = gltf.animations.find((clip) => clip.name === 'pass');
        this.actions.stop = this.mixer.clipAction(makeStopClip(passClip));
        this.actions.stop.setLoop(THREE.LoopOnce, 1);
        this.actions.stop.clampWhenFinished = true;
        this.actions.free_kick = this.mixer.clipAction(makeFreeKickClip(passClip));
        this.actions.free_kick.setLoop(THREE.LoopOnce, 1);
        this.actions.free_kick.clampWhenFinished = true;
        this.actions.free_kick.setEffectiveTimeScale(KICK_ANIMATION_SPEED);
      }
      this.modelReady = true;
      this.playAction(this.kickTime > 0 ? this.kickAnimation : 'idle');
      if (this.actions.idle) this.actions.idle.time = (this.jerseyNumber % 5) * .13;
    }).catch((error) => {
      console.warn('3B oyuncu modeli yüklenemedi; geçici model kullanılacak.', error);
    });
  }

  updateLocomotionBlend(targetAction) {
    const isOneShot = ['pass', 'free_kick', 'stop'].includes(targetAction);
    if (isOneShot) {
      for (const name of ['idle', 'walk', 'sprint']) {
        if (this.actions[name]) this.actions[name].setEffectiveWeight(0);
      }
      return;
    }
    for (const name of ['pass', 'free_kick', 'stop']) {
      if (this.actions[name]) {
        this.actions[name].stop();
        this.actions[name].setEffectiveWeight(0);
      }
    }
    const s = this.speed;
    let wIdle = 0, wWalk = 0, wSprint = 0;
    if (this.backpedaling && s > .2) {
      wWalk = THREE.MathUtils.clamp(s / 3.0, 0, 1);
      wIdle = 1 - wWalk;
    } else if (s <= .25) {
      wIdle = 1;
    } else if (s < 3.4) {
      const t = THREE.MathUtils.smoothstep(s, .25, 3.4);
      wIdle = 1 - t;
      wWalk = t;
    } else if (s < 5.6) {
      const t = THREE.MathUtils.smoothstep(s, 3.4, 5.6);
      wWalk = 1 - t;
      wSprint = t;
    } else {
      wSprint = 1;
    }
    if (this.actions.idle) this.actions.idle.setEffectiveWeight(wIdle);
    if (this.actions.walk) {
      this.actions.walk.setEffectiveWeight(wWalk);
      this.actions.walk.setEffectiveTimeScale(this.backpedaling ? -.85 : THREE.MathUtils.clamp(s / 4.2, .75, 1.35));
    }
    if (this.actions.sprint) {
      this.actions.sprint.setEffectiveWeight(wSprint);
      this.actions.sprint.setEffectiveTimeScale(THREE.MathUtils.clamp(s / 6.8, .85, 1.2));
    }
    this.currentAction = targetAction;
  }

  playAction(name) {
    const next = this.actions[name];
    if (!next) return;
    if (['idle', 'walk', 'sprint'].includes(name)) {
      this.updateLocomotionBlend(name);
      return;
    }
    if (this.currentAction === name) return;
    this.updateLocomotionBlend(name);
    next.reset().setEffectiveWeight(1).play();
    if (name === 'pass' || name === 'free_kick') next.setEffectiveTimeScale(KICK_ANIMATION_SPEED);
    this.currentAction = name;
  }

  setPov(enabled) {
    this.isPov = enabled;
    this.markers.visible = !enabled;
    this.fallback.visible = !enabled && !this.modelReady;
    this.povLegs.visible = enabled;
    this.applyPovVisibility();
  }

  applyPovVisibility() {
    if (!this.rig) return;
    this.rig.traverse((object) => {
      if (!object.isMesh) return;
      object.visible = !this.isPov;
    });
  }

  face(directionX, directionZ, dt) {
    if (Math.hypot(directionX, directionZ) < .001) return;
    const angle = Math.atan2(-directionX, -directionZ);
    const speedFactor = 1 - .32 * THREE.MathUtils.clamp(this.speed / 7.2, 0, 1);
    // FC 27 jockey / close-control responsive turn rate
    const turnRate = this.shielding ? .05 + 3.6 * (1 - (this.shieldPressure || 0)) ** 2 : 12 * speedFactor;
    this.group.rotation.y = smoothAngle(this.group.rotation.y, angle, 1 - Math.exp(-turnRate * dt));
    this.direction.set(-Math.sin(this.group.rotation.y), 0, -Math.cos(this.group.rotation.y));
  }

  update(dt, moveX, moveZ, sprint, charging, fixedFacing = null, closeControl = false, locked = false) {
    if (locked) {
      const followDrag = Math.exp(-7.5 * dt);
      this.velocity.multiplyScalar(followDrag);
      this.speed = Math.hypot(this.velocity.x, this.velocity.z);
      this.position.addScaledVector(this.velocity, dt);
      this.position.x = THREE.MathUtils.clamp(this.position.x, -33.2, 33.2);
      this.position.z = THREE.MathUtils.clamp(this.position.z, -51.4, 51.4);
      this.turnBlend = (this.turnBlend || 0) * Math.exp(-8 * dt);
      this.braking = (this.braking || 0) * Math.exp(-10 * dt);
      if (fixedFacing) this.face(fixedFacing.x, fixedFacing.z, dt);
      this.updateAnimation(dt);
      return;
    }
    const desired = new THREE.Vector3(moveX, 0, moveZ);
    if (desired.lengthSq() > 1) desired.normalize();
    let brakingTarget = 0;
    if (desired.lengthSq() > .01 && this.speed > 1.0) {
      const normalized = desired.clone().normalize();
      const cross = this.direction.x * normalized.z - this.direction.z * normalized.x;
      const dot = THREE.MathUtils.clamp(this.direction.x * normalized.x + this.direction.z * normalized.z, -1, 1);
      const angle = Math.atan2(cross, dot);
      const amount = THREE.MathUtils.clamp(Math.abs(angle) / 1.2, 0, 1);
      this.turnBlend = Math.max((this.turnBlend || 0) * Math.exp(-6 * dt), amount);
      if (Math.abs(angle) > .08) this.turnSide = Math.sign(angle);
      if (dot < -.25 && this.speed > 3.2) brakingTarget = THREE.MathUtils.clamp((-dot - .25) * 1.4, 0, 1);
    } else {
      this.turnBlend = (this.turnBlend || 0) * Math.exp(-6 * dt);
      if (desired.lengthSq() <= .01 && this.speed > 2.5) brakingTarget = .65;
    }
    this.braking = (this.braking || 0) + (brakingTarget - (this.braking || 0)) * (1 - Math.exp(-10 * dt));

    // FC 27: Off-balance dribbling retains ~86% momentum instead of stopping dead on contact
    const balanceMod = this.offBalanceTime > 0 ? .86 : 1;
    const targetSpeed = (sprint ? 7.2 : 4.8) * (charging ? .82 : 1) * (closeControl ? .76 : 1) * balanceMod;
    desired.multiplyScalar(targetSpeed);
    const accelRate = desired.lengthSq() > .01 ? (brakingTarget > .4 ? 8.5 : 12.5) : 11;
    const response = 1 - Math.exp(-accelRate * dt);
    this.velocity.x += (desired.x - this.velocity.x) * response;
    this.velocity.z += (desired.z - this.velocity.z) * response;
    this.speed = Math.hypot(this.velocity.x, this.velocity.z);
    this.position.addScaledVector(this.velocity, dt);
    this.position.x = THREE.MathUtils.clamp(this.position.x, -33.2, 33.2);
    this.position.z = THREE.MathUtils.clamp(this.position.z, -51.4, 51.4);
    if (fixedFacing) this.face(fixedFacing.x, fixedFacing.z, dt);
    else if (desired.lengthSq() > .04) this.face(desired.x, desired.z, dt);
    this.updateAnimation(dt);
  }

  holdForAction() {
    this.velocity.multiplyScalar(.62);
    this.speed = Math.hypot(this.velocity.x, this.velocity.z);
  }

  triggerOffBalance(side = 1) {
    if (this.offBalanceTime > .15) return;
    this.offBalanceTime = .52;
    this.offBalanceSide = side || 1;
  }

  chooseStrikeSide(ballPosition) {
    if (!ballPosition) return 'right';
    const rx = ballPosition.x - this.position.x;
    const rz = ballPosition.z - this.position.z;
    const rightX = -this.direction.z;
    const rightZ = this.direction.x;
    const lateral = rx * rightX + rz * rightZ;
    return lateral < -.12 ? 'left' : 'right';
  }

  setChargePose(style, progress, ballPosition = null) {
    if (ballPosition) this.strikeSide = this.chooseStrikeSide(ballPosition);
    this.chargePose = { type: 'windup', style, progress: THREE.MathUtils.clamp(progress, 0, 1), side: this.strikeSide === 'left' ? -1 : 1 };
  }

  clearChargePose() { this.chargePose = null; }

  setPlantFoot(point) { this.plantFoot = point ? point.clone() : null; }
  requestBall(duration = .6) { this.callForBall = duration; }
  avoidBallFor(duration = .5) { this.avoidBall = duration; }
  startPostPassRun(duration = 1.2) { this.postPassRun = duration; }

  updateAnimation(dt) {
    const movement = THREE.MathUtils.clamp(this.speed / 6, 0, 1);
    this.phase += dt * (4 + movement * 7) * (this.backpedaling ? -1 : 1);
    this.breathPhase = (this.breathPhase || 0) + dt * 1.4;
    this.balanceSway = Math.sin(this.phase * .5 + this.animPhaseOffset) * .015 * (this.speed / 7.2);
    this.strideBob = Math.abs(Math.sin(this.phase)) * .035 * movement;
    const swing = Math.sin(this.phase) * movement;
    this.legs[0].rotation.x = swing * .65;
    this.legs[1].rotation.x = -swing * .65;
    this.shins[0].rotation.x = Math.max(0, -swing) * .50;
    this.shins[1].rotation.x = Math.max(0, swing) * .50;
    this.arms[0].rotation.x = -swing * .42;
    this.arms[1].rotation.x = swing * .42;
    this.arms[0].rotation.z = -.12 - movement * .09;
    this.arms[1].rotation.z = .12 + movement * .09;
    this.torso.rotation.x = -movement * .075 + (this.braking || 0) * .12;
    this.torso.rotation.z = Math.sin(this.phase) * .025 * movement;
    this.torso.position.y = this.strideBob;
    this.legs[0].rotation.y = -.12 * swing;
    this.legs[1].rotation.y = .12 * swing;
    this.torso.rotation.z += (this.turnSide || 0) * (this.turnBlend || 0) * .10;

    const kickIdx = this.strikeSide === 'left' ? 0 : 1;
    const plantIdx = 1 - kickIdx;

    if (this.shielding && !this.kickTime && !this.chargePose) {
      this.arms[0].rotation.z = -.58;
      this.arms[1].rotation.z = .58;
      this.legs[0].rotation.z = -.11;
      this.legs[1].rotation.z = .11;
      this.torso.rotation.x = -.10;
    }
    if (this.tackleTime > 0 && !this.kickTime) {
      const tackle = Math.sin(Math.PI * (1 - this.tackleTime / .48));
      this.legs[1].rotation.x = 1.0 * tackle;
      this.shins[1].rotation.x = -.35 * tackle;
      this.arms[0].rotation.z = -.48 * tackle;
    }
    if (this.chargePose && !this.kickTime) {
      const wind = .2 + .35 * this.chargePose.progress;
      this.legs[kickIdx].rotation.x = -wind;
      this.shins[kickIdx].rotation.x = .3 * wind;
      this.legs[plantIdx].rotation.x = .18 * wind;
      this.arms[plantIdx].rotation.z = (plantIdx === 0 ? -1 : 1) * .22 * wind;
    }
    if (this.kickTime > 0) {
      this.kickTime = Math.max(0, this.kickTime - dt);
      const progress = 1 - this.kickTime / KICK_DURATION;
      const contactRatio = (this.kickContact || KICK_CONTACT_DELAY) / KICK_DURATION;
      const windup = progress < contactRatio ? progress / contactRatio : 1;
      const follow = progress >= contactRatio ? (progress - contactRatio) / Math.max(.001, 1 - contactRatio) : 0;
      this.kickPhase = progress < contactRatio ? 'windup' : 'follow';
      const kick = Math.sin(Math.PI * THREE.MathUtils.clamp(progress, 0, 1));
      const isScoop = this.kickStyle === 'chip' || this.kickStyle === 'panenka';
      if (this.kickAnimation === 'free_kick') {
        const contact = KICK_CONTACT_DELAY / KICK_DURATION;
        const wind = progress < contact ? Math.sin(Math.PI * progress / contact) : 0;
        const swingPhase = THREE.MathUtils.smoothstep(progress, .32, .72) *
          (1 - THREE.MathUtils.smoothstep(progress, .82, 1));
        this.legs[kickIdx].rotation.x = -.65 * wind + 1.45 * swingPhase;
        this.shins[kickIdx].rotation.x = .35 * wind - .45 * swingPhase;
        this.arms[0].rotation.z = -.6 * Math.max(wind, swingPhase);
        this.arms[1].rotation.z = .6 * Math.max(wind, swingPhase);
      } else {
        this.legs[kickIdx].rotation.x = (isScoop ? .62 : 1.17) * kick;
        this.shins[kickIdx].rotation.x = (isScoop ? -.15 : -.5) * kick;
        this.legs[plantIdx].rotation.x = -.25 * kick;
      }
      this.arms[plantIdx].rotation.x = -.55 * kick;
      this.arms[kickIdx].rotation.x = .45 * kick;
      if (['cross', 'corner_cross', 'practice_cross'].includes(this.kickStyle)) this.torso.rotation.x = .16 * kick;
      else if (isScoop) this.torso.rotation.x = .14 * kick;
      if (this.fallback) this.fallback.rotation.x = this.kickStyle === 'bicycle' ? -.65 * kick
        : this.kickStyle === 'diving_header' ? .48 * kick : 0;
    } else if (this.fallback) this.fallback.rotation.x = 0;
    if (this.skillPose?.type === 'keeper_dive') {
      const reach = this.skillPose.reach ?? Math.sin(Math.PI * this.skillPose.progress);
      this.arms[0].rotation.z = -3.0 * reach;
      this.arms[1].rotation.z = 3.0 * reach;
      this.arms[0].rotation.x = -.12 * reach;
      this.arms[1].rotation.x = -.12 * reach;
      this.legs[0].rotation.z = -.12 * reach;
      this.legs[1].rotation.z = .12 * reach;
    } else {
      this.legs[0].rotation.z = this.shielding ? -.11 : 0;
      this.legs[1].rotation.z = this.shielding ? .11 : 0;
    }
    if (this.stopTime > 0) this.stopTime = Math.max(0, this.stopTime - dt);
    if (this.dummyTime > 0) this.dummyTime = Math.max(0, this.dummyTime - dt);
    if (this.animSeed === undefined) this.animSeed = 0;
    if (this.callForBall > 0) this.callForBall = Math.max(0, this.callForBall - dt);
    if (this.avoidBall > 0) this.avoidBall = Math.max(0, this.avoidBall - dt);
    if (this.postPassRun > 0) this.postPassRun = Math.max(0, this.postPassRun - dt);
    this.scanTime += dt;
    if (this.tackleTime > 0) this.tackleTime = Math.max(0, this.tackleTime - dt);
    if (this.offBalanceTime > 0) this.offBalanceTime = Math.max(0, this.offBalanceTime - dt);
    if (this.slideTackleTime > 0) {
      this.slideTackleTime = Math.max(0, this.slideTackleTime - dt);
      if (this.bodyPivot) {
        const sPulse = Math.sin(Math.PI * (1 - this.slideTackleTime / .52));
        this.bodyPivot.rotation.x = 1.15 * sPulse;
        this.bodyPivot.position.y = .92 - .62 * sPulse;
      }
      if (this.slideTackleTime <= 0 && this.bodyPivot && !this.skillPose) {
        this.bodyPivot.rotation.x = 0;
        this.bodyPivot.position.y = .92;
      }
    }
    if (this.mixer) {
      for (let i = this.poseOverlays.length - 1; i >= 0; i--) {
        const { bone, rotation } = this.poseOverlays[i];
        bone.quaternion.multiply(rotation.clone().invert());
      }
      this.poseOverlays.length = 0;
      const action = this.kickTime > 0 ? (this.kickAnimation || 'pass') : this.stopTime > 0 ? 'stop'
        : this.backpedaling && this.speed > .25 ? 'walk' : this.speed > 3.8 ? 'sprint'
        : this.speed > .25 ? 'walk' : 'idle';
      this.playAction(action);
      this.mixer.update(dt);
      this.applySkillPose();
    }
    this.updatePovLegs();
  }

  startSkill(type, side = 1) {
    this.kickTime = 0;
    this.stopTime = 0;
    this.skillPose = { type, progress: 0, side };
  }

  setSkillPose(type, progress, side = 1) {
    this.skillPose = { type, progress, side };
  }

  setKeeperPose(pose) {
    this.skillPose = { type: 'keeper_dive', progress: pose.progress, side: pose.side, reach: pose.reach };
    if (this.bodyPivot) {
      const facingSign = Math.cos(this.group.rotation.y) >= 0 ? 1 : -1;
      this.bodyPivot.rotation.z = -pose.side * facingSign * pose.angle;
      this.bodyPivot.position.y = pose.hipHeight;
    }
  }

  endSkill() {
    this.skillPose = null;
    if (this.bodyPivot) { this.bodyPivot.rotation.z = 0; this.bodyPivot.rotation.x = 0; this.bodyPivot.position.y = .92; }
    if (this.rig) { this.rig.rotation.y = Math.PI / 2; this.rig.rotation.z = 0; this.rig.position.y = 0; }
  }

  applySkillPose() {
    if (!this.rig) return;
    this.rig.rotation.y = Math.PI / 2;
    this.rig.rotation.z = 0;
	this.rig.position.y = 0;
    const pose = this.skillPose || (this.dummyTime > 0
      ? { type: 'dummy_receive', progress: 1 - this.dummyTime / .48, side: 1 }
      : this.kickTime > 0 ? { type: `strike_${this.kickStyle}`, progress: 1 - this.kickTime / KICK_DURATION, side: this.strikeSide === 'left' ? -1 : 1 }
      : this.slideTackleTime > 0 ? { type: 'slide_tackle', progress: 1 - this.slideTackleTime / .52, side: 1 }
      : this.tackleTime > 0 ? { type: 'tackle', progress: 1 - this.tackleTime / .48, side: 1 }
      : this.offBalanceTime > 0 ? { type: 'off_balance', progress: 1 - this.offBalanceTime / .52, side: this.offBalanceSide }
      : this.chargePose || (this.shielding ? { type: 'shield', progress: .5, side: 1 }
      : this.postPassRun > 0 ? { type: 'post_pass_run', progress: 1 - this.postPassRun / 1.2, side: this.turnSide || 1 }
      : this.callForBall > 0 ? { type: 'call_for_ball', progress: 1 - this.callForBall / .6, side: 1 }
      : this.avoidBall > 0 ? { type: 'avoid_ball', progress: 1 - this.avoidBall / .5, side: 1 }
      : this.speed > .25 ? { type: 'locomotion', progress: (this.phase + (this.animPhaseOffset || 0)) / (2 * Math.PI), side: this.turnSide || 1 }
      : (Math.sin((this.scanTime || 0) * .55 + (this.animPhaseOffset || 0)) > .55 ? { type: 'idle_scan', progress: ((this.scanTime || 0) % 3) / 3, side: 1 }
      : Math.sin(this.scanTime * .6) > .85 ? { type: 'scan', progress: this.scanTime, side: 1 }
      : this.stopTime > 0 ? { type: 'trap', progress: 1 - this.stopTime / .46, side: 1 }
      : null)));
    if (!pose) return;
    const { type, progress: t, side } = pose;
    const pulse = Math.sin(Math.PI * Math.max(0, Math.min(1, t)));
    const wave = Math.sin(2 * Math.PI * t);
    const turn = type === 'roulette' ? 2 * Math.PI * t
      : type === 'cruyff' || type === 'crossover' ? side * .65 * pulse
      : type === 'matthews' || type === 'fake_shot' || type === 'fake_cross' ? side * .25 * wave : 0;
    this.rig.rotation.y += turn;
    const axisX = new THREE.Vector3(1, 0, 0);
    const axisY = new THREE.Vector3(0, 1, 0);
    const axisZ = new THREE.Vector3(0, 0, 1);
    const rotate = (name, axis, angle) => {
      const bone = this.bones[name];
      if (bone) {
        const rotation = new THREE.Quaternion().setFromAxisAngle(axis, angle);
        bone.quaternion.multiply(rotation);
        this.poseOverlays.push({ bone, rotation });
      }
    };
    const movingLeg = side >= 0 ? 'right' : 'left';
    const otherLeg = side >= 0 ? 'left' : 'right';
    const isLeftStrike = this.strikeSide === 'left';
    const strikeLeg = isLeftStrike ? 'left' : 'right';
    const plantLeg = isLeftStrike ? 'right' : 'left';
    const mirrorSign = isLeftStrike ? -1 : 1;

    if (type === 'off_balance') {
      // FC 27 Off-balance dribbling: torso sways & arms counter-balance through physical challenge
      rotate('middle', axisX, side * .32 * pulse);
      rotate('middle', axisZ, -.16 * pulse);
      rotate('left_shoulder', axisX, -.55 * pulse);
      rotate('right_shoulder', axisX, .55 * pulse);
      this.rig.rotation.z = side * .18 * pulse;
    } else if (type === 'locomotion') {
      const stride = Math.sin(this.phase + (this.animPhaseOffset || 0));
      const amount = Math.min(1, this.speed / 5);
      const breath = Math.sin(this.breathPhase || 0) * .012;
      const sway = this.balanceSway || 0;
      const lean = (this.turnSide || 0) * (this.turnBlend || 0);
      const brake = this.braking || 0;
      const avoid = this.avoidance ? .22 : 0;
      rotate('right_ankle', axisX, (-.16 * stride - .14 * lean) * amount);
      rotate('left_ankle', axisX, (.16 * stride + .14 * lean) * amount);
      rotate('right_thigh', axisX, (-.07 * stride * amount) + sway);
      rotate('left_thigh', axisX, (.07 * stride * amount) - sway);
      rotate('middle', axisX, breath);
      rotate('middle', axisX, -.15 * lean + avoid);
      rotate('middle', axisZ, .14 * brake);
      rotate('left_shoulder', axisX, -.18 * lean - avoid);
      rotate('right_shoulder', axisX, -.18 * lean + avoid);
      this.rig.rotation.z = -.11 * lean;
    } else if (type === 'windup') {
      const wind = .18 + .32 * THREE.MathUtils.clamp(t, 0, 1);
      rotate(`${strikeLeg}_thigh`, axisZ, (isLeftStrike ? .75 : .65) * wind);
      rotate(`${strikeLeg}_knee`, axisZ, -.55 * wind);
      rotate(`${strikeLeg}_ankle`, axisX, -.24 * mirrorSign * wind);
      rotate(`${plantLeg}_thigh`, axisZ, -.22 * wind);
      rotate(`${plantLeg}_knee`, axisZ, .28 * wind);
      rotate('middle', axisZ, -.18 * wind);
      rotate('middle', axisX, -.16 * mirrorSign * wind);
      rotate(`${plantLeg}_shoulder`, axisX, -.35 * mirrorSign * wind);
    } else if (type === 'idle_scan') {
      const scanWave = Math.sin((this.scanTime || 0) * .9 + (this.animPhaseOffset || 0));
      rotate('middle', axisY, scanWave * .28);
      rotate('middle', axisX, Math.sin(this.breathPhase || 0) * .03);
    } else if (type === 'trap') {
      rotate('right_thigh', axisZ, -.36 * pulse);
      rotate('right_ankle', axisZ, .30 * pulse);
      rotate('middle', axisZ, -.10 * pulse);
    } else if (type === 'shield') {
      rotate('left_shoulder', axisX, -.65);
      rotate('right_shoulder', axisX, .65);
      rotate('left_elbow', axisZ, -.20);
      rotate('right_elbow', axisZ, -.20);
      rotate('left_thigh', axisX, -.11);
      rotate('right_thigh', axisX, .11);
      rotate('middle', axisZ, -.10);
    } else if (type === 'tackle') {
      rotate('right_thigh', axisZ, -.85 * pulse);
      rotate('right_knee', axisZ, .45 * pulse);
      rotate('right_ankle', axisX, -.18 * pulse);
      rotate('left_shoulder', axisX, -.35 * pulse);
      rotate('middle', axisZ, -.12 * pulse);
    } else if (type === 'slide_tackle') {
      rotate('right_thigh', axisZ, -1.15 * pulse);
      rotate('left_thigh', axisZ, .75 * pulse);
      rotate('left_knee', axisZ, -1.1 * pulse);
      rotate('left_shoulder', axisX, -.65 * pulse);
      rotate('right_shoulder', axisX, .65 * pulse);
    } else if (type.startsWith('strike_')) {
      const style = type.slice(7);
      const contact = (this.kickContact || KICK_CONTACT_DELAY) / KICK_DURATION;
      const windRatio = t < contact ? t / Math.max(.001, contact) : 1;
      const followRatio = t >= contact ? (t - contact) / Math.max(.001, 1 - contact) : 0;
      const windPulse = Math.sin(Math.PI * .5 * windRatio);
      const followPulse = Math.sin(Math.PI * .5 * followRatio);
      const stylePulse = windRatio < 1
        ? windPulse * .55
        : .55 + .45 * followPulse;

      if (isLeftStrike && this.kickAnimation !== 'free_kick') {
        rotate('right_thigh', axisZ, .72 * pulse);
        rotate('right_knee', axisZ, -.45 * pulse);
        rotate('left_thigh', axisZ, -.88 * pulse);
        rotate('left_knee', axisZ, .35 * pulse);
        rotate('middle', axisX, -.22 * pulse);
      }

      if (['finesse', 'trivela', 'free_curve', 'blitz'].includes(style)) {
        rotate(`${strikeLeg}_ankle`, axisX, (this.kickFoot === 'inside' ? -.42 : .42) * mirrorSign * stylePulse);
        rotate(`${strikeLeg}_thigh`, axisX, (this.kickFoot === 'inside' ? -.14 : .18) * mirrorSign * stylePulse);
        rotate('middle', axisX, -.14 * mirrorSign * stylePulse);
      } else if (['volley', 'half_volley', 'bicycle'].includes(style)) {
        rotate(`${strikeLeg}_thigh`, axisZ, -.8 * stylePulse);
        rotate(`${strikeLeg}_knee`, axisZ, .55 * stylePulse);
        if (style === 'bicycle') {
          this.rig.rotation.z = -.85 * stylePulse;
          this.rig.position.y = .30 * stylePulse;
          rotate(`${plantLeg}_thigh`, axisZ, .5 * stylePulse);
        }
      } else if (style === 'header') {
        this.rig.position.y = .12 * stylePulse;
        rotate('middle', axisZ, .24 * stylePulse);
      } else if (style === 'diving_header') {
        this.rig.rotation.z = .58 * stylePulse;
        this.rig.position.y = .18 * stylePulse;
        rotate('middle', axisZ, .22 * stylePulse);
      } else if (style === 'chip' || style === 'panenka') {
        rotate(`${strikeLeg}_thigh`, axisZ, .34 * stylePulse);
        rotate(`${strikeLeg}_knee`, axisZ, -.32 * stylePulse);
        rotate(`${strikeLeg}_ankle`, axisZ, .46 * stylePulse);
        rotate(`${plantLeg}_knee`, axisZ, .24 * stylePulse);
        rotate('middle', axisZ, .22 * stylePulse);
        rotate('left_shoulder', axisX, -.28 * stylePulse);
        rotate('right_shoulder', axisX, .28 * stylePulse);
      } else if (['cross', 'corner_cross', 'practice_cross'].includes(style)) {
        rotate(`${strikeLeg}_thigh`, axisZ, -.40 * stylePulse);
        rotate(`${strikeLeg}_ankle`, axisX, .20 * mirrorSign * stylePulse);
        rotate('middle', axisZ, .20 * stylePulse);
        rotate(`${plantLeg}_thigh`, axisZ, .12 * stylePulse);
      } else if (['pass', 'driven_pass', 'short_pass', 'through', 'lob_pass', 'lob_through'].includes(style)) {
        rotate(`${strikeLeg}_ankle`, axisX, -.25 * mirrorSign * stylePulse);
        rotate(`${strikeLeg}_thigh`, axisZ, (style === 'driven_pass' ? -.24 : -.14) * stylePulse);
        rotate('middle', axisZ, style === 'through' || style === 'driven_pass' ? -.16 * stylePulse : -.06 * stylePulse);
      } else if (['shot', 'low', 'knuckle', 'dipping', 'rising'].includes(style)) {
        rotate(`${strikeLeg}_thigh`, axisZ, -.25 * stylePulse);
        rotate(`${strikeLeg}_knee`, axisZ, .22 * stylePulse);
        rotate(`${strikeLeg}_ankle`, axisZ, (style === 'low' ? -.20 : .12) * stylePulse);
        rotate('middle', axisZ, (style === 'rising' ? .16 : -.08) * stylePulse);
      }
      if (this.kickAnimation === 'free_kick') {
        const wind = t < contact ? Math.sin(Math.PI * t / contact) : 0;
        const follow = t > contact ? Math.sin(Math.PI * (t - contact) / (1 - contact)) : 0;
        rotate('right_thigh', axisZ, -.20 * wind);
        rotate('left_shoulder', axisX, -.42 * Math.max(wind, follow));
        rotate('right_shoulder', axisX, .38 * Math.max(wind, follow));
        rotate('middle', axisZ, -.10 * wind + .12 * follow);
      }
    } else if (type === 'call_for_ball') {
      rotate('right_shoulder', axisZ, -1.4 * pulse);
      rotate('right_elbow', axisZ, -.8 * pulse);
      rotate('middle', axisZ, .12 * pulse);
    } else if (type === 'avoid_ball') {
      rotate('middle', axisX, .22 * pulse);
      rotate('left_thigh', axisZ, .3 * pulse);
      rotate('right_thigh', axisZ, -.3 * pulse);
    } else if (type === 'scan') {
      rotate('middle', axisY, Math.sin(t * 6) * .35);
    } else if (type === 'post_pass_run') {
      const stride = Math.sin(this.phase * 1.3);
      rotate('left_thigh', axisX, .5 * stride * pulse);
      rotate('right_thigh', axisX, -.5 * stride * pulse);
      rotate('middle', axisX, -.15 * pulse);
    } else if (type === 'keeper_dive') {
      const reach = pose.reach ?? pulse;
      rotate('left_shoulder', axisX, 2.40 * reach);
      rotate('right_shoulder', axisX, -2.40 * reach);
      rotate('left_elbow', axisZ, -.24 * reach);
      rotate('right_elbow', axisZ, -.24 * reach);
      rotate('left_thigh', axisZ, .14 * reach);
      rotate('right_thigh', axisZ, -.14 * reach);
    } else if (type === 'step_over') {
      rotate(`${movingLeg}_thigh`, axisZ, -.85 * pulse);
      rotate(`${movingLeg}_thigh`, axisX, side * .8 * wave * pulse);
      rotate(`${movingLeg}_knee`, axisZ, .65 * pulse);
    } else if (type === 'ball_roll') {
      rotate(`${movingLeg}_thigh`, axisZ, -.7 * pulse);
      rotate(`${movingLeg}_thigh`, axisX, side * .6 * pulse);
      rotate(`${movingLeg}_ankle`, axisZ, .5 * pulse);
    } else if (type === 'rainbow') {
      rotate(`${movingLeg}_thigh`, axisZ, 1.0 * pulse);
      rotate(`${movingLeg}_knee`, axisZ, -1.0 * pulse);
      rotate('middle', axisZ, -.25 * pulse);
    } else if (type === 'fake_shot' || type === 'fake_cross') {
      rotate(`${movingLeg}_thigh`, axisZ, -.95 * pulse);
      rotate(`${movingLeg}_knee`, axisZ, .5 * pulse);
      rotate('middle', axisX, side * .25 * pulse);
    } else if (type === 'dummy_receive') {
      rotate('right_thigh', axisX, .32 * pulse);
      rotate('left_thigh', axisX, -.32 * pulse);
      rotate('middle', axisX, -.15 * pulse);
    } else {
      const twisting = ['heel_chop', 'cruyff', 'crossover', 'scotch', 'roulette'].includes(type);
      rotate(`${movingLeg}_thigh`, axisZ, (twisting ? .7 : -.75) * pulse);
      rotate(`${movingLeg}_thigh`, axisX, side * .38 * wave * pulse);
      rotate(`${movingLeg}_knee`, axisZ, -.6 * pulse);
      rotate(`${otherLeg}_thigh`, axisZ, .3 * pulse);
      rotate('middle', axisX, side * .22 * pulse);
    }
  }

  stopBall() {
    if (this.kickTime > 0) return;
    this.dummyTime = 0;
    this.stopTime = .46;
    this.playAction('stop');
  }

  dummyReceive() {
    this.stopTime = 0;
    this.dummyTime = .48;
  }

  beginTackle() {
    this.stopTime = 0;
    this.shielding = false;
    this.tackleTime = .48;
  }

  beginSlideTackle() {
    this.stopTime = 0;
    this.shielding = false;
    this.slideTackleTime = .52;
  }

  kick(style = 'shot', foot = 'inside', contactDelay = KICK_CONTACT_DELAY, { freeKick = false, ballPosition = null } = {}) {
    this.stopTime = 0;
    this.clearChargePose();
    this.holdForAction();
    this.kickStyle = style;
    this.kickFoot = foot || 'inside';
    this.strikeSide = freeKick ? 'right' : this.chooseStrikeSide(ballPosition);
    this.kickAnimation = freeKick ? 'free_kick' : 'pass';
    this.backpedaling = false;
    const maxSkip = contactDelay <= 0 ? KICK_CONTACT_DELAY : .25;
    const skip = THREE.MathUtils.clamp(KICK_CONTACT_DELAY - contactDelay, 0, maxSkip);
    this.kickTime = KICK_DURATION - skip;
    this.kickContact = Math.max(.02, contactDelay / KICK_ANIMATION_SPEED);
    this.kickFollow = Math.max(.12, KICK_DURATION - this.kickContact);
    this.kickPhase = 'windup';
    this.playAction(this.kickAnimation);
    if (this.actions[this.kickAnimation] && skip) this.actions[this.kickAnimation].time = skip * KICK_ANIMATION_SPEED;
  }

  setKickStyle(style, foot = this.kickFoot) {
    this.kickStyle = style;
    this.kickFoot = foot || 'inside';
  }

  reset() {
    this.position.set(...PLAYER_START);
    this.velocity.set(0, 0, 0);
    this.group.rotation.y = 0;
    this.direction.set(0, 0, -1);
    this.speed = 0;
    this.kickTime = 0;
    this.strikeSide = 'right';
    this.kickAnimation = 'pass';
    this.backpedaling = false;
    this.chargePose = null;
    this.turnBlend = 0;
    this.turnSide = 0;
    this.braking = 0;
    this.strideBob = 0;
    this.stopTime = 0;
    this.dummyTime = 0;
    this.tackleTime = 0;
    this.slideTackleTime = 0;
    this.offBalanceTime = 0;
    this.offBalanceSide = 1;
    this.avoidance = false;
    this.shielding = false;
    this.shieldPressure = 0;
    this.endSkill();
    this.breathPhase = (this.animSeed || 0) * 1.37 % (Math.PI * 2);
    this.balanceSway = 0;
    this.callForBall = 0;
    this.avoidBall = 0;
    this.scanTime = 0;
    this.postPassRun = 0;
    this.playAction('idle');
  }
}