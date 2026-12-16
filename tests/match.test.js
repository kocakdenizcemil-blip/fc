import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { PracticeMatch } from '../src/game/match.js';

const actor=(x,z)=>({position:new THREE.Vector3(x,0,z),direction:new THREE.Vector3(0,0,-1),velocity:new THREE.Vector3(),
  group:{visible:true},kick(type,foot,delay){this.lastKick={type,foot,delay};},stopBall(){this.stopped=true;}});
function fixture() {
  const own=[actor(0,-32),actor(7,-40)], away=[actor(1,-32),actor(-7,-18)];
  const match=Object.create(PracticeMatch.prototype);
  Object.assign(match,{ours:own,theirs:away,owner:own[0],ownerTime:1,score:[0,0],pending:null,
    stats:{aiPasses:0,aiShots:0,ownPasses:0,ownShots:0,tackles:0,captures:0}});
  const ball={position:new THREE.Vector3(.25,.11,-33),velocity:new THREE.Vector3(),wasControlled:true,
    distanceFrom(p){return Math.hypot(this.position.x-p.position.x,this.position.z-p.position.z)},syncMesh(){this.synced=true;}};
  return {match,own,away,ball};
}

test('aktif takım arkadaşı kale yakınında şut kararı alır', () => {
  const {match,own,ball}=fixture();
  match.chooseAIDecision(own[0],ball);
  assert.equal(match.pending.type,'shot');
  assert.equal(match.pending.shotOptions.goalEnd,-1);
  assert.equal(own[0].lastKick.type,'shot');
});

test('baskı altındaki rakip uygun takım arkadaşına pas kararı alır', () => {
  const {match,own,away,ball}=fixture();
  away[0].position.set(0,0,-10); own[0].position.set(1,0,-10);
  away[1].position.set(3,0,0); ball.position.set(0,.11,-9);
  match.owner=away[0]; match.ownerTime=1;
  match.chooseAIDecision(away[0],ball);
  assert.equal(match.pending.type,'pass');
  assert.equal(match.pending.targetActor,away[1]);
  assert.equal(away[0].lastKick.type,'pass');
});

test('müdahale zamanlıdır: açık top kazanılır ve sahiplik fiziksel olarak savunmacıya geçer', () => {
  const {match,own,away,ball}=fixture();
  match.owner=away[0];
  away[0].position.set(0,0,-32); away[0].direction.set(0,0,-1);
  own[0].position.set(0,0,-33.3); ball.position.set(0,.11,-32.72);
  const game={player:own[1],notify(){},selectActor(actor){this.player=actor;}};
  assert.equal(match.tryTackle(own[0],ball,game),true);
  assert.equal(match.owner,away[0], 'tuşa basmak henüz topu transfer etmez');
  match.updateChallenge(.10,ball,game);
  assert.equal(match.owner,away[0], 'temas öncesi hala rakipte');
  match.updateChallenge(.10,ball,game);
  assert.equal(match.owner,own[0]);
  assert.ok(ball.distanceFrom(own[0])<=1.150001);
  assert.equal(ball.wasControlled,true);
  assert.equal(game.player,own[0], 'kontrol gecikmeden topu alan oyuncuya geçer');
  assert.equal(match.stats.tackles,1);
});

test('iki kalede gol skoru ve sonraki başlangıç tarafı doğru değişir', () => {
  const {match}=fixture();
  match.onGoal(-1);assert.deepEqual(match.score,[1,0]);assert.equal(match.kickoffSide,'opponent');
  match.onGoal(1);assert.deepEqual(match.score,[1,1]);assert.equal(match.kickoffSide,'own');
});

test('rakip yapay zekâ pozitif uçtaki kaleye şut çeker', () => {
  const {match,away,ball}=fixture();
  away[0].position.set(0,0,32);ball.position.set(.25,.11,33);
  match.owner=away[0];match.ownerTime=1;
  match.chooseAIDecision(away[0],ball);
  assert.equal(match.pending.type,'shot');
  assert.equal(match.pending.shotOptions.goalEnd,1);
  assert.ok(match.pending.direction.z>0);
});

test('baskı yoksa gerideki arkadaşa sürekli geri pas yerine top ileri taşınır', () => {
  const {match,own,away,ball}=fixture();
  away[0].position.set(0,0,5);away[1].position.set(6,0,-5);
  own[0].position.set(-20,0,-10);own[1].position.set(20,0,-10);
  ball.position.set(0,.11,6);match.owner=away[0];match.ownerTime=1.2;
  match.chooseAIDecision(away[0],ball);
  assert.equal(match.pending,null);
});

test('baskı altında bile ileri yönde oyuncu yoksa geridekine sahte ileri pas seçilmez', () => {
  const {match,own,away,ball}=fixture();
  away[0].position.set(0,0,5);away[1].position.set(6,0,-5);
  own[0].position.set(1,0,5);own[1].position.set(20,0,-10);
  ball.position.set(0,.11,6);match.owner=away[0];match.ownerTime=1.2;
  match.chooseAIDecision(away[0],ball);
  assert.equal(match.pending,null);
});

test('ceza sahasında baskı altındaki yapay zekâ pas döngüsüne girmeden şut dener', () => {
  for(const team of ['own','opponent']) {
    const {match,own,away,ball}=fixture();
    const carrier=team==='own'?own[0]:away[0], defender=team==='own'?away[0]:own[0];
    const end=team==='own'?-1:1;
    carrier.position.set(4,0,end*38);defender.position.set(5,0,end*38);
    ball.position.set(4,.11,end*39);match.owner=carrier;match.ownerTime=.62;
    match.chooseAIDecision(carrier,ball);
    assert.equal(match.pending?.type,'shot',`${team} baskıdayken şut`);
    assert.equal(match.pending.shotOptions.goalEnd,end);
  }
});

test('çok geniş açıda kale çizgisine yakın olmak tek başına yapay şutu tetiklemez', () => {
  const {match,own,away,ball}=fixture();
  own[0].position.set(28,0,-36);ball.position.set(28,.11,-37);
  away[0].position.set(-10,0,0);away[1].position.set(0,0,0);
  match.owner=own[0];match.ownerTime=.62;
  match.chooseAIDecision(own[0],ball);
  assert.equal(match.pending,null);
});

test('yapay zekâ pası kısa temas süresi, şutu normal temas süresi kullanır', async () => {
  const {PASS_CONTACT_DELAY,KICK_CONTACT_DELAY}=await import('../src/game/player.js');
  const {match,own}=fixture();
  match.queueAIKick(own[0],{type:'pass',targetActor:own[1]});
  assert.equal(match.pending.delay,PASS_CONTACT_DELAY);assert.equal(own[0].lastKick.delay,PASS_CONTACT_DELAY);
  match.queueAIKick(own[0],{type:'shot'});
  assert.equal(match.pending.delay,KICK_CONTACT_DELAY);assert.equal(own[0].lastKick.delay,KICK_CONTACT_DELAY);
});

test('rakip topu alırsa oyuncu kontrolü rakibe veya hedeflenmiş takım arkadaşına geçmez',()=>{
  const {match,own,away,ball}=fixture();
  const game={player:own[0],notify(){},selectActor(actor){this.player=actor;},passReceiver:own[1]};
  ball.position.set(away[0].position.x,.11,away[0].position.z);
  match.transfer(away[0],ball,game);
  assert.equal(match.owner,away[0]);assert.equal(game.player,own[0]);
  assert.equal(game.passReceiver,null);assert.ok(ball.distanceFrom(away[0])<.01);
});

test('kullanıcının kendi pası, komut verilmedikçe otomatik AI tek pasına çevrilmez',()=>{
  const {match,own,ball}=fixture();
  match.lastKickWasAI=false;match.lastKicker=own[0];match.lastReceiver=own[1];match.consecutiveAIFirstTouches=0;
  ball.kick=()=>{throw new Error('kullanıcının yerine pas verilmemeli')};
  assert.equal(match.tryAIFirstTouch(own[1],ball,{player:own[0]}),false);
});

test('kaleye yakın sınırda AI gereksiz pas yerine şut dener',()=>{
  const {match,own,ball}=fixture();
  own[0].position.set(-6,0,-29.4);ball.position.set(-5.9,.11,-30.2);
  match.owner=own[0];match.ownerTime=.8;
  match.chooseAIDecision(own[0],ball);
  assert.equal(match.pending?.type,'shot');
});
