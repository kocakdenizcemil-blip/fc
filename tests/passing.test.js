import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { selectReceiver, receiverPoint, canFirstTouch, selectFirstTouchReceiver, selectAIOutlet, waitForThroughRun, throughRunTarget } from '../src/game/passing.js';
import { Ball } from '../src/game/ball.js';
import { targetedKickParameters } from '../src/game/shots.js';
const v = (x, y, z) => new THREE.Vector3(x, y, z);
const actor = (x, z, dx = 0, dz = -1) => ({ position: v(x,0,z), direction: v(dx,0,dz), velocity: v(0,0,0), group: { visible: true } });

function simulation(passer, start) {
  const ball = Object.create(Ball.prototype);
  Object.assign(ball, { position: start.clone(), velocity: v(0,0,0), spin: 0, kickCooldown: 0,
    scored: false, scoredEnd: 0, outOfPlay: false, wasControlled: true, netHits: 0,
    boardHits: 0, frameHits: 0, syncMesh() {} });
  return ball;
}

test('yön tuşu gövde yönünü geçersiz kılar; yanlış yönde oyuncu seçilmez', () => {
  const passer = actor(0,-34,0,1); // body faces away from the explicitly aimed receiver
  const receiver = actor(0,-43);
  const hidden = actor(0,-35); hidden.group.visible = false;
  const goalkeeper = actor(0,-36); goalkeeper.isGoalkeeper = true;
  const players=[passer,hidden,goalkeeper,receiver];
  assert.equal(selectReceiver(passer,players,passer.direction,'pass',-1),null, 'arkadaki oyuncuya sessizce pas atılmaz');
  const chosen = selectReceiver(passer,players,v(0,0,-1),'pass',-1);
  assert.equal(chosen,receiver);
  const ball = simulation(passer,v(.25,.11,-35));
  assert.ok(ball.kick(passer,{type:'pass',power:.4,direction:passer.direction,target:receiverPoint(chosen,'pass',-1)}));
  assert.ok(ball.velocity.z < 0, 'top bedenin değil alıcının yönüne gitmeli');
});

test('sağ ve sol kanat ortası hangi yöne bakılırsa bakılsın ceza sahasındaki oyuncuyu seçer', () => {
  for (const flank of [-1,1]) {
    const passer = actor(flank*30,-48,flank,0);
    const inside = actor(2,-43);
    const outside = actor(flank*26,-42);
    for (const direction of [v(flank,0,0),v(-flank,0,0),v(0,0,1)]) {
      assert.equal(selectReceiver(passer,[passer,inside,outside],direction,'cross',-1),inside);
    }
    const target = receiverPoint(inside,'cross',-1);
    const ball = simulation(passer,v(flank*29.8,.11,-48));
    assert.ok(ball.kick(passer,{type:'cross',power:.6,direction:passer.direction,target}));
    let closest=Infinity, arrivalHeight=0;
    for (let i=0;i<500&&!ball.outOfPlay;i++) {
      ball.update(1/120,passer);
      const d=Math.hypot(ball.position.x-target.x,ball.position.z-target.z);
      if(d<closest){closest=d;arrivalHeight=ball.position.y;}
      if(d<.2) break;
    }
    assert.ok(closest<.2,`kanat ${flank}: hedefe mesafe ${closest}`);
    assert.ok(Math.abs(arrivalHeight-target.y)<.35,`orta yüksekliği ${arrivalHeight}`);
  }
});

test('normal pas ayaklara, ara pas koşu yoluna, havadan ara pas daha yükseğe hedeflenir', () => {
  const receiver=actor(3,-30); receiver.velocity.set(1,0,-4);
  const pass=receiverPoint(receiver,'pass',-1);
  const through=receiverPoint(receiver,'through',-1);
  const loft=receiverPoint(receiver,'lob_through',-1);
  assert.ok(Math.abs(pass.z-receiver.position.z)<1);
  assert.ok(through.z < pass.z-3);
  assert.equal(pass.y,.11);
  assert.equal(loft.y,.5);
  const ground=targetedKickParameters(v(0,.11,-20),through,'through',.5);
  const aerial=targetedKickParameters(v(0,.11,-20),loft,'lob_through',.5);
  assert.ok(ground.velocity.y < .2);
  assert.ok(aerial.velocity.y > 3);
});

test('hedef sabitken basılı tutma pas yönünü değiştirmez, hızı yalnız biraz artırır', () => {
  const from=v(20,.11,-24), to=v(-8,.11,-32);
  for (const kind of ['pass','short_pass','through']) {
    const soft=targetedKickParameters(from,to,kind,.1).velocity;
    const strong=targetedKickParameters(from,to,kind,.9).velocity;
    const a=soft.clone().setY(0), b=strong.clone().setY(0);
    assert.ok(b.length()>a.length());
    assert.ok(b.length()/a.length()<1.2);
    assert.ok(a.normalize().distanceTo(b.normalize()) < 1e-12);
  }
});

test('ayak pası ve ara pas yer sürtünmesine rağmen hedefe ulaşır', () => {
  const passer=actor(0,-25), target=actor(12,-34);
  for (const type of ['pass','through']) {
    const point=receiverPoint(target,type,-1), ball=simulation(passer,v(.25,.11,-26));
    assert.ok(ball.kick(passer,{type,power:.5,direction:v(0,0,1),target:point}));
    let closest=Infinity;
    for(let i=0;i<600;i++){
      ball.update(1/120,passer);
      closest=Math.min(closest,Math.hypot(ball.position.x-point.x,ball.position.z-point.z));
      if(closest<.2) break;
    }
    assert.ok(closest<.2,`${type}: ${closest}`);
  }
});

test('ileri yön gerideki oyuncuyu seçmez, ters okla geri pas bilinçli olarak seçilir', () => {
  const passer=actor(0,0),ahead=actor(7,-10),behind=actor(0,3),side=actor(-12,-.4);
  assert.equal(selectReceiver(passer,[passer,ahead,behind,side],v(0,0,-1),'pass',-1),ahead);
  assert.equal(selectReceiver(passer,[passer,behind,side],v(0,0,-1),'pass',-1),null);
  assert.equal(selectReceiver(passer,[passer,ahead,behind,side],v(0,0,1),'pass',-1),behind);
  assert.equal(selectReceiver(passer,[passer,ahead,behind,side],v(-1,0,0),'pass',-1),side);
  for(const kind of ['pass','through','lob_pass','lob_through']) {
    assert.equal(selectReceiver(passer,[passer,behind],v(0,0,-1),kind,-1),null,kind);
  }
});

test('kısa, orta ve uzun yer pasları sürtünmeye rağmen fiziksel alım menziline ulaşır', () => {
  for(const [distance,limit] of [[4,.6],[10,1.0],[20,1.55],[30,2.25],[40,2.5],[60,2.6],[80,3]]) {
    // Long examples stay within the pitch instead of passing through a goal.
    const passer=actor(12,distance/2),start=v(12,.11,distance/2),target=v(12,.11,-distance/2);
    const ball=simulation(passer,start);
    assert.ok(ball.kick(passer,{type:'pass',power:.1,direction:v(0,0,-1),target}));
    let elapsed=0;
    while(elapsed<limit && Math.abs(ball.position.z-target.z)>.85) {
      ball.update(1/120,passer);elapsed+=1/120;
    }
    assert.ok(Math.abs(ball.position.z-target.z)<=.85,`${distance} m pas ${limit} saniyede ulaşmadı`);
  }
});

test('geri veya yana ara pas koşu hedefi de seçilen yöne uzanır',()=>{
  const receiver=actor(0,2);
  for(const kind of ['through','lob_through']) {
    const backward=receiverPoint(receiver,kind,-1,v(0,0,1));
    const sideways=receiverPoint(receiver,kind,-1,v(1,0,0));
    assert.ok(backward.z>receiver.position.z+2.39,kind);
    assert.ok(sideways.x>receiver.position.x+2.39,kind);
  }
});

test('tek pas için top serbest, yaklaşan, temas mesafesinde ve alçakta olmalı', () => {
  const receiver=actor(0,0),ball=simulation(receiver,v(0,.11,.8));
  ball.wasControlled=false;ball.velocity.set(0,0,-8);
  assert.equal(canFirstTouch(ball,receiver),true);
  ball.velocity.set(0,0,8);assert.equal(canFirstTouch(ball,receiver),false,'uzaklaşan top');
  ball.velocity.set(0,0,0);assert.equal(canFirstTouch(ball,receiver),false,'durmuş top');
  ball.velocity.set(0,0,-8);ball.position.z=.86;assert.equal(canFirstTouch(ball,receiver),false,'uzak top');
  ball.position.z=.8;ball.position.y=.72;assert.equal(canFirstTouch(ball,receiver),false,'çok yüksek');
  ball.position.y=.7;assert.equal(canFirstTouch(ball,receiver),true,'alçak havadan geliş');
  ball.kickCooldown=.01;assert.equal(canFirstTouch(ball,receiver),false,'erken ikinci temas');
  ball.kickCooldown=0;ball.wasControlled=true;assert.equal(canFirstTouch(ball,receiver),false,'önceden tutulmuş');
});

test('tek pasın fiziksel teması topu konum değiştirmeden yönlendirir; alçak gelen topa da vurabilir', () => {
  const receiver=actor(0,0),target=actor(3,-7),ball=simulation(receiver,v(0,.70,.8));
  ball.wasControlled=false;ball.velocity.set(0,-2,-9);const contact=ball.position.clone();
  assert.equal(ball.kick(receiver,{type:'pass',firstTouch:false,target:receiverPoint(target)}),false,'normal pas bu yükseklikte kaçırır');
  assert.equal(ball.kick(receiver,{type:'pass',firstTouch:true,target:receiverPoint(target)}),true);
  assert.deepEqual(ball.position.toArray(),contact.toArray(),'top oyuncuya ışınlanmamalı');
  assert.equal(ball.wasControlled,false);assert.ok(ball.velocity.z< -5);assert.ok(ball.velocity.x>1);
  ball.kickCooldown=0;ball.position.y=.72;
  assert.equal(ball.kick(receiver,{type:'pass',firstTouch:true,target:receiverPoint(target)}),false,'yüksek topa erişilemez');
});

test('tek pas yönü oyuncu merkezine değil gerçek temas noktasına göre de korunur', () => {
  const receiver=actor(0,0),tooClose=actor(0,-.4),ahead=actor(0,-5),back=actor(0,4);
  const ball=v(0,.11,-.8),players=[receiver,tooClose,ahead,back];
  assert.equal(selectFirstTouchReceiver(receiver,[receiver,tooClose,back],v(0,0,-1),'pass',-1,ball),null);
  assert.equal(selectFirstTouchReceiver(receiver,players,v(0,0,-1),'pass',-1,ball),ahead);
  assert.equal(selectFirstTouchReceiver(receiver,players,v(0,0,1),'through',-1,ball),back);
  assert.ok(receiverPoint(back,'through',-1,v(0,0,1)).z>back.position.z+2);
});

test('AI tek pas için müsait ve yolu kapalı olmayan ileri veya yan oyuncuyu arar', () => {
  for(const end of [-1,1]){
    const passer=actor(0,0),safe=actor(7,end*2),marked=actor(0,end*9),behind=actor(-6,-end*5);
    const opponent=actor(0,end*8.8);
    const players=[passer,safe,marked,behind];
    assert.equal(selectAIOutlet(passer,players,[opponent],end,passer.position),safe);
    assert.equal(selectAIOutlet(passer,players,[opponent],end,passer.position,safe),null,'eski pasöre ve geriye dönmez');
    const blocker=actor(3.5,end);
    assert.equal(selectAIOutlet(passer,players,[opponent,blocker],end,passer.position),null,'pas yolu kapalı');
  }
});

test('ara pas koşan oyuncuya daha fazla boş alan bırakır, ters yöndeki hız seçilen yönü bozmaz',()=>{
  const receiver=actor(0,-10),forward=v(0,0,-1);
  const stationary=receiverPoint(receiver,'through',-1,forward);
  receiver.velocity.set(0,0,-6);
  const running=receiverPoint(receiver,'through',-1,forward);
  assert.ok(running.z<stationary.z-1.5);
  receiver.velocity.set(0,0,7);
  const wrongWay=receiverPoint(receiver,'through',-1,forward);
  assert.ok(wrongWay.z<receiver.position.z-3);
  const standard=targetedKickParameters(v(0,.11,0),v(0,.11,-12),'pass',.3).velocity;
  const through=targetedKickParameters(v(0,.11,0),v(0,.11,-12),'through',.3).velocity;
  assert.ok(through.length()>standard.length()*1.2,'ara pas koşucuyu yakalayacak tempoda');
});

test('koşan alıcı ara pası top önüne çıkınca karşılar; tek pasla gelen topa önceden vurabilir',()=>{
  const receiver=actor(0,0),ball=simulation(receiver,v(0,.11,.6));
  receiver.velocity.set(0,0,-6);ball.wasControlled=false;ball.flightType='through';ball.velocity.set(0,0,-14);
  assert.equal(waitForThroughRun(ball,receiver),true,'top koşucunun arkasındayken durdurulmaz');
  assert.equal(canFirstTouch(ball,receiver),true,'isteğe bağlı tek pas ilk temas anında mümkün');
  ball.position.z=-.1;
  assert.equal(waitForThroughRun(ball,receiver),false,'top koşucunun önüne çıktı');
  ball.flightType='pass';ball.position.z=.6;
  assert.equal(waitForThroughRun(ball,receiver),false,'normal ayak pası bekletilmez');
});

test('ara pasta koşucu yalnız top kendi koşu hattındaysa hedefin ötesine devam eder',()=>{
  const target=v(5,.11,-10),run=v(0,0,-1);
  const inLine=throughRunTarget(target,run,v(2,0,-18));
  const square=throughRunTarget(target,run,v(18,0,-2));
  assert.ok(inLine.z<target.z-1.8,'aynı hatta koşu devam etmeli');
  assert.deepEqual(square.toArray(),target.toArray(),'yan topun kesişimi aşılmamalı');
  const boundary=throughRunTarget(v(32.5,.11,-49.7),run,v(0,0,-18));
  assert.ok(boundary.z>=-50.5,'koşu saha dışına taşmamalı');
});
