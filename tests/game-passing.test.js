import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Game } from '../src/game/game.js';

const actor = (x,z) => ({position:new THREE.Vector3(x,0,z),direction:new THREE.Vector3(0,0,-1),
  velocity:new THREE.Vector3(),group:{visible:true},clearChargePose(){}});
function chargingFixture() {
  const player=actor(0,0),first=actor(0,-4),other=actor(1,-5);
  const game=Object.create(Game.prototype);
  Object.assign(game,{player,primaryPlayer:player,actors:[player,first,other],practiceMode:'free',practicePhase:'ready',
    chargeReceiver:first,chargeKind:'pass',chargeKey:'KeyS',chargeOptions:null,charging:true,
    shotDirection:new THREE.Vector3(0,0,-1),shotType:'shot',charge:.2,aimSelected:true,
    passGuide:{visible:true},ui:{charge:{classList:{add(){}}}},
    directionInput(){return new THREE.Vector3()},updatePassGuide(){},notify(msg){this.message=msg},
    queueAction(type,power,direction,options){this.queued={type,power,direction,options};return true;}});
  return {game,player,first,other};
}

test('pas hazırlanırken seçilen oyuncu yönde kaldıkça hedef kararlı; geriye çıkarsa yeniden seçilir',()=>{
  const {game,first,other}=chargingFixture();
  other.position.set(0,0,-2); // newly closer does not silently steal a valid selection
  game.updateChargeAim();assert.equal(game.chargeReceiver,first);
  first.position.z=2; // teammate moves behind before release
  game.releaseCharge(false);
  assert.equal(game.queued.options.targetActor,other);
  assert.ok(game.queued.options.target.z<game.player.position.z);
});

test('seçilmiş alıcı vuruş temasına kadar ters yöne kaçarsa yanlış yöne pas vurulmaz',()=>{
  const {game,player,first}=chargingFixture();
  first.position.z=2;
  let kicked=false;game.ball={kick(){kicked=true;return true;}};
  const action={actor:player,type:'pass',power:.2,targetActor:first,direction:new THREE.Vector3(0,0,-1),
    passDirection:new THREE.Vector3(0,0,-1)};
  assert.equal(game.finishKick(action),false);
  assert.equal(kicked,false);
  assert.match(game.message,/ALICI YÖNDEN ÇIKTI/);
});

test('tek pas komutu kurtarış, araya girme, iptal veya süre dolunca eski topa uygulanmaz',()=>{
  const player=actor(0,0),receiver=actor(0,-5),opponent=actor(0,-3);
  function fixture(){
    const game=Object.create(Game.prototype);
    Object.assign(game,{player,actors:[player,receiver],practiceMode:'match',gameTime:1,
      passReceiver:receiver,pendingAction:null,
      match:{owner:null,teamOf:a=>a===opponent?'opponent':'own'},
      ball:{flightType:'pass',wasControlled:false,scored:false,outOfPlay:false},
      bufferedPass:{receiver,launched:true,expires:5}});
    return game;
  }
  let game=fixture();game.updateBufferedPass();assert.ok(game.bufferedPass,'temiz pas hâlâ yolda');
  game.ball.flightType=null;game.updateBufferedPass();assert.equal(game.bufferedPass,null,'kaleci kurtarışı');
  game=fixture();game.match.owner=opponent;game.updateBufferedPass();assert.equal(game.bufferedPass,null,'rakip araya girdi');
  game=fixture();game.passReceiver=player;game.updateBufferedPass();assert.equal(game.bufferedPass,null,'başka oyuncu topa ulaştı');
  game=fixture();game.ball.outOfPlay=true;game.updateBufferedPass();assert.equal(game.bufferedPass,null,'top dışarı çıktı');
  game=fixture();game.gameTime=5.01;game.updateBufferedPass();assert.equal(game.bufferedPass,null,'süre doldu');
  game=fixture();game.ball.wasControlled=true;game.updateBufferedPass();assert.equal(game.bufferedPass,null,'manuel top kontrolü');
});

test('arkasında kalan ara pasta oyuncu otomatik koşmaz, top önündeyse koşuyu korur',()=>{
  const player=actor(0,-10),game=Object.create(Game.prototype);
  Object.assign(game,{actors:[player],ball:{position:new THREE.Vector3(0,.11,-9.6)}});
  player.velocity.set(0,0,-5);
  assert.equal(game.beginThroughRun(player),false);
  assert.equal(game.receiveRun,undefined);
  game.ball.position.z=-10.2;
  assert.equal(game.beginThroughRun(player),true);
  assert.equal(game.lastReceiveRun.actor,0);
  assert.ok(game.lastReceiveRun.ballAhead>.1);
});
