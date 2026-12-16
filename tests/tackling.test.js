import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { assessTackle, pressTarget, keepOutsideCarrier } from '../src/game/tackling.js';
import { PracticeMatch } from '../src/game/match.js';
const player=(x,z)=>({position:new THREE.Vector3(x,0,z),direction:new THREE.Vector3(0,0,-1),velocity:new THREE.Vector3(),
  group:{visible:true},shielding:false,stopBall(){},beginTackle(){this.tackling=true;}});
const ballAt=(x,z)=>({position:new THREE.Vector3(x,.11,z),velocity:new THREE.Vector3(),wasControlled:true,
  distanceFrom(p){return Math.hypot(this.position.x-p.position.x,this.position.z-p.position.z)},syncMesh(){}});

test('arkadaki oyuncu yakın diye vücudun içinden top alamaz; ön açı açıktır',()=>{
  const carrier=player(0,0),ball=ballAt(0,-.72);
  const behind=player(0,.55),front=player(0,-1.3);
  let assessment=assessTackle(behind,carrier,ball);
  assert.equal(assessment.reason,'body');assert.equal(assessment.possible,false);
  assert.ok(assessment.ballDistance<1.36,'yalnız mesafe kontrolü haksız top çalardı');
  assessment=assessTackle(front,carrier,ball);
  assert.equal(assessment.possible,true);assert.equal(assessment.reason,'open');
  // A dribble touch slightly behind the centre must not turn a rear run into
  // a free steal just because the defender is near the lagging ball.
  ball.position.z=.2;assessment=assessTackle(behind,carrier,ball);
  assert.equal(assessment.reason,'body');assert.ok(assessment.bodyFront<-.9);
});

test('C vücudun yanındaki koruma açısını genişletir ama önden top alınabilir',()=>{
  const carrier=player(0,0),side=player(.9,0),front=player(0,-1.3),ball=ballAt(0,-.72);
  assert.equal(assessTackle(side,carrier,ball).possible,true);
  carrier.shielding=true;
  assert.equal(assessTackle(side,carrier,ball).reason,'body');
  assert.equal(assessTackle(front,carrier,ball).possible,true,'C yenilmezlik sağlamaz');
  ball.position.y=1;assert.equal(assessTackle(front,carrier,ball).reason,'height');
});

test('müdahale başladığında değil temas anında yeniden hesaplanır',()=>{
  const own=[player(0,0),player(8,0)],away=[player(0,-1.3),player(20,0)],ball=ballAt(0,-.72);
  const match=Object.create(PracticeMatch.prototype);
  Object.assign(match,{ours:own,theirs:away,owner:own[0],ownerTime:1,pending:null,challenge:null,
    tackleCooldowns:new Map(),stats:{tackles:0,captures:0}});
  const game={player:own[0],notify(){},selectActor(){}};
  assert.equal(match.beginChallenge(away[0],ball,game),true);assert.ok(away[0].tackling);
  assert.equal(match.owner,own[0]);match.updateChallenge(.12,ball,game);
  // The carrier turns and takes the ball away during the commitment.
  own[0].position.z=2;ball.position.z=1.28;
  match.updateChallenge(.13,ball,game);
  assert.equal(match.owner,own[0]);assert.equal(match.stats.tackles,0);
  assert.equal(match.lastTackle.success,false);assert.equal(match.lastTackle.reason,'reach');
});

test('baskıdaki rakip gövdenin etrafına yönelir ve üzerinden geçemez',()=>{
  const carrier=player(0,0),defender=player(0,.6),ball=ballAt(0,-.72);
  const target=pressTarget(defender,carrier,ball);
  assert.ok(Math.abs(target.x)>1,'arkada beklemek yerine omuzdan dolaşır');
  keepOutsideCarrier(defender,carrier);
  assert.ok(defender.position.distanceTo(carrier.position)>=.779);
});
