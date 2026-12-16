import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { GoalkeeperAI, createTrainingWall, keeperDivePose, sweepCapsule } from '../src/game/defending.js';
import { Ball } from '../src/game/ball.js';

function goalkeeperPlayer() {
  const group = new THREE.Group();
  return {
    group, position: group.position, direction: new THREE.Vector3(), velocity: new THREE.Vector3(),
    markers: { visible: true }, speed: 0, skillPose: null, modelReady: true,
    reset() { this.position.set(0,0,0); this.velocity.set(0,0,0); this.skillPose=null; },
    setKeeperPose(pose) { this.skillPose={type:'keeper_dive', ...pose}; },
    endSkill() { this.skillPose=null; },
    update(dt,x,z,sprint,charging,facing,close,locked) {
      if (locked) { this.speed=0; this.velocity.set(0,0,0); return; }
      this.speed=Math.abs(x)*(sprint?7.2:4.8); this.position.x+=x*this.speed*dt;
    },
  };
}
function fakeBall(x=0,y=1,z=-51.4) {
  return { position: new THREE.Vector3(x,y,z), velocity: new THREE.Vector3(0,-1,-18), spin:0,
    wasControlled:false,scored:false,flightType:'shot',flightAge:.3,assistedGoal:-1,
    assistCorner:false,assistWaypoint:null,syncMesh() { this.synced=true; } };
}
function simulation(end, x=2, y=1.7) {
  const keeper = new GoalkeeperAI(goalkeeperPlayer(),end);
  const ball=Object.create(Ball.prototype);
  Object.assign(ball, {position:new THREE.Vector3(x,y,end*44),velocity:new THREE.Vector3(0,0,end*20),spin:0,
    wasControlled:false,scored:false,scoredEnd:0,outOfPlay:false,flightType:'shot',flightGravity:9.81,
    flightAge:.1,kickCooldown:1,netHits:0,frameHits:0,boardHits:0,stadiumHits:0, syncMesh() {} });
  ball.previousPosition=ball.position.clone();
  const bystander={position:new THREE.Vector3(20,0,20),velocity:new THREE.Vector3(),speed:0};
  return {keeper,ball,bystander};
}

test('kaleci itilir, havalanır, yerde kalır ve ayağa kalkar', () => {
  const flight=.60, jump=1.0;
  const first=keeperDivePose(.04,flight,jump), flying=keeperDivePose(.42,flight,jump);
  const ground=keeperDivePose(.9,flight,jump), gettingUp=keeperDivePose(1.5,flight,jump);
  assert.equal(first.phase,'launch'); assert.equal(flying.phase,'flight');
  assert.ok(flying.angle>1 && flying.hipHeight>1.2);
  assert.equal(ground.phase,'ground'); assert.ok(ground.angle>1.45 && ground.hipHeight<.45);
  assert.equal(gettingUp.phase,'recover'); assert.ok(gettingUp.angle<ground.angle);
  assert.equal(keeperDivePose(1.9,flight,jump).angle,0);
});

test('iki kalede gerçek top yaklaşınca yanal uçuş ve yerde bekleme sürer', () => {
  for (const end of [-1,1]) for(const side of [-1,1]) {
    const {keeper,ball,bystander}=simulation(end,2*side);
    let flight=false, groundFrames=0, recovery=false, maxHeight=0, maxRoll=0;
    for(let i=0;i<300;i++) {
      keeper.update(1/120,ball); ball.update(1/120,bystander); keeper.trySave(ball);
      flight ||= keeper.divePhase==='flight'; recovery ||= keeper.divePhase==='recover';
      if(keeper.divePhase==='ground') groundFrames++;
      maxHeight=Math.max(maxHeight,keeper.pose.hipHeight);maxRoll=Math.max(maxRoll,keeper.pose.angle);
    }
    assert.ok(flight && recovery, `safhalar ${end}/${side}`);
    assert.ok(groundFrames>=60, `iniş sadece ${groundFrames} kare`);
    assert.ok(maxHeight>1 && maxRoll>1.45, 'görünür sıçrama ve yatış');
    assert.equal(keeper.divePhase,'ready'); assert.equal(keeper.player.skillPose,null);
    assert.equal(keeper.saves,1, `${end}/${side}: topa temas`);
    assert.equal(ball.scored,false); assert.ok(ball.velocity.z*end<0, 'kurtarış topu sahaya iter');
    assert.ok(keeper.lastContact.position.x*side>1.5, 'temas atlanan tarafta');
  }
});

test('süpürülmüş top vücuttan geçmez, yakında olmayan top kurtarılmaz', () => {
  for(const end of [-1,1]) {
    const keeper=new GoalkeeperAI(goalkeeperPlayer(),end), z=keeper.player.position.z-end*.38;
    const ball=fakeBall(0,1,z+end*.7);ball.previousPosition=new THREE.Vector3(0,1,z-end*.8);
    ball.velocity.set(0,0,end*130);ball.assistedGoal=end;
    assert.equal(keeper.trySave(ball),true, `hızlı top ${end}`);
    assert.ok(ball.velocity.z*end<0);assert.ok(ball.velocity.length()<130);
    assert.equal(ball.assistedGoal,0);assert.equal(keeper.saves,1);assert.equal(ball.synced,true);
    assert.ok(Math.abs(ball.position.z-z)<.42, 'temas gövde yüzeyinde');
    keeper.saveCooldown=0;
    ball.previousPosition.set(4.7,1,z-end*.8);ball.position.set(4.7,1,z+end*.7);
    ball.velocity.set(0,0,end*130);
    assert.equal(keeper.trySave(ball),false,'uzaktaki top manyetik biçimde yakalanmamalı');
  }
  const capsuleA=new THREE.Vector3(0,-1,0), capsuleB=new THREE.Vector3(0,1,0);
  const hit=sweepCapsule(new THREE.Vector3(0,0,3),new THREE.Vector3(0,0,-3),capsuleA,capsuleB,.4);
  assert.ok(hit && hit.t>0 && hit.t<1 && hit.normal.z>0);
  assert.equal(sweepCapsule(new THREE.Vector3(1,0,3),new THREE.Vector3(1,0,-3),capsuleA,capsuleB,.4),null);
});

test('merkeze Panenka kaleciyi bazen erken yana yatırabilir', () => {
  const keeper=new GoalkeeperAI(goalkeeperPlayer(),-1);
  const sequence=[.1,.9]; keeper.random=()=>sequence.shift();
  const ball=fakeBall(0,1,-46); ball.velocity.set(0,0,-15); ball.flightType='panenka';
  keeper.update(.1,ball);
  assert.equal(keeper.diveTarget,2.35);
  assert.ok(keeper.player.position.x>0);
});

test('frikik barajı top ile kale arasında yerleşir ve çarpan topu geri sektirir', () => {
  const scene=new THREE.Scene();
  const wall=createTrainingWall(scene);
  wall.place(new THREE.Vector3(0,.11,-35),-1);
  assert.equal(wall.visible,true);
  assert.equal(wall.members.length,4);
  const m=wall.members[1].position;
  assert.ok(m.z < -35 && m.z > -52.5);
  const ball=fakeBall(m.x,1,m.z+.3);
  ball.velocity.set(0,0,-20);
  assert.equal(wall.update(1/120,ball),true);
  assert.ok(ball.velocity.z>0);
  assert.equal(wall.hits,1);
  assert.ok(wall.members.some(member=>member.position.y>0),'baraj sıçramalı');
  wall.hide(); assert.equal(wall.visible,false);
});

test('şut gerçek kaleciyi geçebilir veya kaleyi kaçırabilir: iki uç ve iki köşe', () => {
  for(const end of [-1,1]) for(const side of [-1,1]) {
    // A quick corner shot beats the reaction and really crosses the line.
    let {keeper,ball,bystander}=simulation(end,3.25*side,2);
    ball.velocity.set(0,1,end*32);
    for(let i=0;i<130;i++) { keeper.update(1/120,ball);ball.update(1/120,bystander);keeper.trySave(ball); }
    assert.equal(ball.scored,true,`köşe golü ${end}/${side}`);
    assert.equal(ball.scoredEnd,end);assert.equal(keeper.saves,0);
    assert.ok(ball.netHits>0, 'gol fileye de temas eder');
    // Wide of the post: no magnetic save or goal.
    ({keeper,ball,bystander}=simulation(end,5*side,1.7));
    for(let i=0;i<220;i++) { keeper.update(1/120,ball);ball.update(1/120,bystander);keeper.trySave(ball); }
    assert.equal(ball.scored,false,`dışarı ${end}/${side}`);
    assert.equal(keeper.saves,0);assert.equal(ball.outOfPlay,true);
    // Over the bar is also not counted as a goal or a save.
    ({keeper,ball,bystander}=simulation(end,.1*side,4.5));
    for(let i=0;i<220;i++) { keeper.update(1/120,ball);ball.update(1/120,bystander);keeper.trySave(ball); }
    assert.equal(ball.scored,false,`üstten dışarı ${end}/${side}`);
    assert.equal(keeper.saves,0);assert.equal(ball.outOfPlay,true);
  }
});
