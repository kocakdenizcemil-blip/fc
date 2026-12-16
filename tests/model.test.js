import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { BALL_RADIUS, START_BALL } from '../src/game/ball.js';
import {
  Player,
  PLAYER_START,
  PLAYER_RIG_OFFSET_Z,
  KICK_ANIMATION_SPEED,
  KICK_CONTACT_DELAY,
  makeFreeKickClip,
} from '../src/game/player.js';

async function loadPlayer() {
  const data = await readFile(new URL('../public/assets/grf_player.glb', import.meta.url));
  const buffer = data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength);
  return new Promise((resolve, reject) => new GLTFLoader().parse(buffer, '', resolve, reject));
}

test('başlangıçta top oyuncunun şut menzilindedir', () => {
  const distance = Math.hypot(START_BALL[0] - PLAYER_START[0], START_BALL[2] - PLAYER_START[2]);
  assert.ok(distance < 1.6, `mesafe: ${distance}`);
  assert.ok(distance > .5, `top oyuncunun içinde: ${distance}`);
});

test('başlangıç konumunda ayak ucu şut anında topa yaklaşır', async () => {
  const gltf = await loadPlayer();
  const clip = gltf.animations.find((animation) => animation.name === 'pass');
  assert.ok(clip, 'Şut için uyarlanan pas animasyonu eksik');
  for (const name of ['idle', 'walk', 'sprint']) {
    assert.ok(gltf.animations.some((animation) => animation.name === name), `${name} animasyonu eksik`);
  }
  const rig = gltf.scene;
  rig.rotation.y = Math.PI / 2;
  rig.position.set(PLAYER_START[0], PLAYER_START[1], PLAYER_START[2] + PLAYER_RIG_OFFSET_Z);
  let boots;
  rig.traverse((object) => {
    if (object.isSkinnedMesh && object.material.name === 'boots') boots = object;
  });
  assert.ok(boots, 'İskeletli ayakkabı ağı bulunamadı');
  const mixer = new THREE.AnimationMixer(rig);
  mixer.clipAction(clip).play();
  mixer.setTime(KICK_CONTACT_DELAY * KICK_ANIMATION_SPEED);
  rig.updateMatrixWorld(true);
  const ball = new THREE.Vector3(...START_BALL);
  const point = new THREE.Vector3();
  let closest = Infinity;
  for (let i = 0; i < boots.geometry.attributes.position.count; i += 1) {
    boots.getVertexPosition(i, point).applyMatrix4(boots.matrixWorld);
    if (point.x > PLAYER_START[0]) closest = Math.min(closest, point.distanceTo(ball));
  }
  assert.ok(closest < BALL_RADIUS + .03, `Ayak–top yüzeyi aralığı: ${(closest - BALL_RADIUS).toFixed(3)} m`);
});

test('çalım kemiği pozları kareler boyunca birikmez ve bitince normale döner', async () => {
  function rigForTest(gltf) {
    const p = Object.create(Player.prototype);
    Object.assign(p, {
      rig: gltf.scene, bones: {}, poseOverlays: [], skillPose: null, dummyTime: 0,
      phase: 0, speed: 0, kickTime: 0, stopTime: 0, currentAction: null,
      legs: [new THREE.Group(), new THREE.Group()], shins: [new THREE.Group(), new THREE.Group()],
      arms: [new THREE.Group(), new THREE.Group()], torso: new THREE.Group(), actions: {},
    });
    p.rig.traverse((object) => { if (object.isBone) p.bones[object.name] = object; });
    p.mixer = new THREE.AnimationMixer(p.rig);
    for (const clip of gltf.animations) p.actions[clip.name] = p.mixer.clipAction(clip);
    p.playAction('idle');
    return p;
  }
  const active = rigForTest(await loadPlayer());
  const reference = rigForTest(await loadPlayer());
  active.setSkillPose('rainbow', .5, 1);
  for (let i = 0; i < 120; i++) {
    active.updateAnimation(1 / 120);
    reference.updateAnimation(1 / 120);
  }
  const difference = active.bones.middle.quaternion.angleTo(reference.bones.middle.quaternion);
  assert.ok(difference > .2 && difference < .3, `gövde açısı birikti: ${difference}`);
  active.endSkill();
  active.updateAnimation(1 / 120);
  reference.updateAnimation(1 / 120);
  for (const name of ['middle', 'right_thigh', 'right_knee']) {
    const angle = active.bones[name].quaternion.angleTo(reference.bones[name].quaternion);
    assert.ok(angle < .0001, `${name} eski poza dönmedi: ${angle}`);
  }
});

test('vuruş kilidinde koşu ve yön girdileri pozisyonu değiştirmez, animasyon ve dönüş sürer', () => {
  const player = Object.create(Player.prototype);
  Object.assign(player, {
    group: new THREE.Group(), position: new THREE.Vector3(2, 0, -34),
    velocity: new THREE.Vector3(3, 0, -6), direction: new THREE.Vector3(0, 0, -1),
    speed: 6.7, turnBlend: 0, turnSide: 0, updates: 0,
    updateAnimation() { this.updates++; },
  });
  for (let i = 0; i < 60; i++) player.update(1 / 120, 1, -1, true, true, { x: 1, z: 0 }, false, true);
  assert.deepEqual(player.position.toArray(), [2, 0, -34]);
  assert.equal(player.speed, 0);
  assert.equal(player.velocity.length(), 0);
  assert.ok(player.direction.x > .9, 'yerinde hedefe dönmeli');
  assert.equal(player.updates, 60);
  player.update(.1, 1, 0, false, false, null, false, false);
  assert.ok(player.position.x > 2, 'kilit bitince hareket devam etmeli');
});

test('koşu ayağı dıştan içe çevirme, hazırlık ve farklı vuruş pozları üretir', () => {
  const player = Object.create(Player.prototype);
  Object.assign(player, {
    rig: new THREE.Group(), bones: {}, poseOverlays: [], skillPose: null, chargePose: null,
    dummyTime: 0, stopTime: 0, kickTime: 0, speed: 5, phase: Math.PI / 2,
    turnBlend: .5, turnSide: 1, kickStyle: 'shot', kickFoot: 'inside',
  });
  for (const name of ['right_ankle', 'left_ankle', 'right_thigh', 'left_thigh', 'right_knee', 'middle']) {
    player.bones[name] = new THREE.Bone();
  }
  const clear = () => {
    for (const bone of Object.values(player.bones)) bone.quaternion.identity();
    player.poseOverlays.length = 0;
  };
  player.applySkillPose();
  const first = player.bones.right_ankle.quaternion.clone();
  assert.ok(first.angleTo(new THREE.Quaternion()) > .1);
  clear(); player.phase += Math.PI; player.applySkillPose();
  assert.ok(first.angleTo(player.bones.right_ankle.quaternion) > .25, 'koşu adımlarında ayak yön değiştirmeli');
  clear(); player.speed = 0; player.setChargePose('cross', .7); player.applySkillPose();
  assert.ok(player.bones.right_thigh.quaternion.angleTo(new THREE.Quaternion()) > .1);
  player.clearChargePose(); player.kickTime = .28;
  clear(); player.kickStyle = 'finesse'; player.kickFoot = 'inside'; player.applySkillPose();
  const inside = player.bones.right_ankle.quaternion.clone();
  clear(); player.kickStyle = 'trivela'; player.kickFoot = 'outside'; player.applySkillPose();
  assert.ok(inside.angleTo(player.bones.right_ankle.quaternion) > .7, 'iç/dış ayak pozları ayrılmalı');
  clear(); player.kickStyle = 'cross'; player.applySkillPose();
  assert.ok(player.bones.middle.quaternion.angleTo(new THREE.Quaternion()) > .1);
});

test('kaleci pozunda beden ve kollar iki kale yönünde döner; yedek model de yatıp kalkar', () => {
  for (const yaw of [0,Math.PI]) {
    const player=Object.create(Player.prototype);
    Object.assign(player,{group:new THREE.Group(),bodyPivot:new THREE.Group(),rig:new THREE.Group(),bones:{},poseOverlays:[],
      skillPose:null,dummyTime:0,stopTime:0,kickTime:0,speed:0,phase:0,turnSide:0,turnBlend:0,
      legs:[new THREE.Group(),new THREE.Group()],shins:[new THREE.Group(),new THREE.Group()],
      arms:[new THREE.Group(),new THREE.Group()],torso:new THREE.Group(),fallback:new THREE.Group(),mixer:null});
    player.group.rotation.y=yaw;
    for(const name of ['left_shoulder','right_shoulder','left_elbow','right_elbow'])player.bones[name]=new THREE.Bone();
    player.setKeeperPose({side:1,angle:1.5,hipHeight:.43,reach:1,progress:.8});
    player.applySkillPose();
    assert.ok(Math.abs(player.bodyPivot.rotation.z)>1.45);
    assert.ok(player.bones.left_shoulder.quaternion.angleTo(new THREE.Quaternion())>2.3);
    assert.ok(player.bones.right_shoulder.quaternion.angleTo(new THREE.Quaternion())>2.3);
    player.updateAnimation(1/120); // no mixer: fallback arms must still reach
    assert.ok(Math.abs(player.arms[0].rotation.z)>2.9);
    assert.ok(Math.abs(player.arms[1].rotation.z)>2.9);
    player.endSkill();
    assert.equal(player.bodyPivot.rotation.z,0);assert.equal(player.bodyPivot.position.y,.92);
  }
});

test('iskeletli kaleci inişte çimin üstünde kalır; iki kalede de ters tarafa yatabilir', async () => {
  for (const [yaw, side] of [[0,1],[Math.PI,1],[0,-1],[Math.PI,-1]]) {
    const gltf=await loadPlayer(), player=Object.create(Player.prototype);
    const group=new THREE.Group(), pivot=new THREE.Group(), anchor=new THREE.Group();
    group.rotation.y=yaw;group.add(pivot);pivot.add(anchor);anchor.position.y=-.92;
    const rig=gltf.scene;rig.rotation.y=Math.PI/2;rig.position.z=PLAYER_RIG_OFFSET_Z;anchor.add(rig);
    Object.assign(player,{group,bodyPivot:pivot,rig,bones:{},poseOverlays:[],skillPose:null,
      dummyTime:0,stopTime:0,kickTime:0,chargePose:null,speed:0,phase:0,turnBlend:0,turnSide:0,
      legs:[new THREE.Group(),new THREE.Group()],shins:[new THREE.Group(),new THREE.Group()],
      arms:[new THREE.Group(),new THREE.Group()],torso:new THREE.Group(),fallback:new THREE.Group(),
      actions:{},currentAction:null});
    rig.traverse(o=>{if(o.isBone)player.bones[o.name]=o;});
    player.mixer=new THREE.AnimationMixer(rig);
    for(const clip of gltf.animations)player.actions[clip.name]=player.mixer.clipAction(clip);
    player.playAction('idle');
    player.setKeeperPose({side,angle:1.5,hipHeight:.432,reach:1,progress:.8});
    for(let i=0;i<20;i++)player.updateAnimation(1/120);
    group.updateMatrixWorld(true);
    let lowest=Infinity,point=new THREE.Vector3();
    rig.traverse(o=>{
      if(!o.isSkinnedMesh)return;
      for(let i=0;i<o.geometry.attributes.position.count;i++){
        o.getVertexPosition(i,point).applyMatrix4(o.matrixWorld);lowest=Math.min(lowest,point.y);
      }
    });
    assert.ok(lowest>-.025,`ayak veya kol çimin altında: ${lowest}`);
    assert.ok(lowest<.2,`inişte zeminden çok uzakta: ${lowest}`);
    assert.equal(Math.sign(player.bodyPivot.rotation.z),yaw===0?-side:side);
  }
});

test('tek pas animasyonu hazırlık yerine temas pozundan başlayıp takip hareketini sürdürür', async () => {
  const {KICK_DURATION}=await import('../src/game/player.js');
  const player=Object.create(Player.prototype);
  Object.assign(player,{velocity:new THREE.Vector3(2,0,0),speed:2,stopTime:.3,chargePose:{},
    actions:{pass:{time:0}},playAction(){}});
  player.kick('pass',null,0);
  assert.equal(player.stopTime,0);
  assert.ok(Math.abs(player.kickTime-(KICK_DURATION-KICK_CONTACT_DELAY))<1e-10);
  assert.ok(Math.abs(player.actions.pass.time-KICK_CONTACT_DELAY*KICK_ANIMATION_SPEED)<1e-10);
});

test('frikikte ayak gerçek temas noktasına ulaşır ve vuruştan sonra ileri-yukarı devam eder', async () => {
  // Verify the actual skinned boot, not just a named animation or ball counter.
  // The free-kick pose should work on both sides and for either spin foot.
  for (const [x, z, foot] of [[4.25,-35.42,'inside'],[-25,-30,'outside'],[25,-47,'inside']]) {
    const gltf=await loadPlayer(), rig=gltf.scene, group=new THREE.Group();
    const ball=new THREE.Vector3(x,BALL_RADIUS,z);
    const forward=new THREE.Vector3(-x,0,-52.5-z).normalize();
    const right=new THREE.Vector3(-forward.z,0,forward.x);
    group.position.copy(ball).addScaledVector(forward,-.94).addScaledVector(right,-.33).setY(0);
    group.rotation.y=Math.atan2(-forward.x,-forward.z);
    rig.rotation.y=Math.PI/2;rig.position.z=PLAYER_RIG_OFFSET_Z;group.add(rig);
    const player=Object.create(Player.prototype);
    Object.assign(player,{group,rig,bones:{},poseOverlays:[],skillPose:null,chargePose:null,
      dummyTime:0,stopTime:0,tackleTime:0,shielding:false,backpedaling:false,phase:0,speed:0,
      velocity:new THREE.Vector3(),kickTime:0,turnSide:0,turnBlend:0,
      legs:[new THREE.Group(),new THREE.Group()],shins:[new THREE.Group(),new THREE.Group()],
      arms:[new THREE.Group(),new THREE.Group()],torso:new THREE.Group(),actions:{},currentAction:null});
    let boots;
    rig.traverse(object=>{
      if(object.isBone)player.bones[object.name]=object;
      if(object.isSkinnedMesh&&object.material.name==='boots')boots=object;
    });
    player.mixer=new THREE.AnimationMixer(rig);
    for(const clip of gltf.animations)player.actions[clip.name]=player.mixer.clipAction(clip);
    const original=gltf.animations.find(clip=>clip.name==='pass');
    player.actions.free_kick=player.mixer.clipAction(makeFreeKickClip(original));
    player.actions.free_kick.setLoop(THREE.LoopOnce,1);player.actions.free_kick.clampWhenFinished=true;
    player.playAction('idle');player.kick('free_curve',foot,KICK_CONTACT_DELAY,{freeKick:true});
    for(let i=0;i<45;i++)player.updateAnimation(1/120);
    assert.equal(player.currentAction,'free_kick');
    group.updateMatrixWorld(true);
    const point=new THREE.Vector3();let nearest=Infinity;
    for(let i=0;i<boots.geometry.attributes.position.count;i++){
      boots.getVertexPosition(i,point).applyMatrix4(boots.matrixWorld);
      nearest=Math.min(nearest,point.distanceTo(ball));
    }
    assert.ok(nearest<BALL_RADIUS+.06,`ayağın top yüzeyine uzaklığı: ${(nearest-BALL_RADIUS).toFixed(3)} m`);
    const atContact=new THREE.Vector3();player.bones.right_ankle.getWorldPosition(atContact);
    for(let i=0;i<12;i++)player.updateAnimation(1/120);
    group.updateMatrixWorld(true);
    const follow=new THREE.Vector3();player.bones.right_ankle.getWorldPosition(follow);
    assert.ok(follow.clone().sub(atContact).dot(forward)>.08,'temastan sonra ayak ileri gider');
    assert.ok(follow.y>atContact.y+.10,'devam hareketinde ayak yükselir');
  }
});
