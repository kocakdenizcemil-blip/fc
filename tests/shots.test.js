import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Ball, BALL_RADIUS, kickParameters } from '../src/game/ball.js';
import { shotAim, shotPlacement, chooseFinesseFoot, chargedShotType, contactShotType, aerialStrikePlan, targetedKickParameters } from '../src/game/shots.js';

const v = (x,y,z) => new THREE.Vector3(x,y,z);
function simulation(x = .25, y = .11, z = -35.42) {
  const ball = Object.create(Ball.prototype);
  Object.assign(ball, { position: v(x,y,z), velocity: v(0,0,0), spin: 0, kickCooldown: 0,
    scored: false, scoredEnd: 0, outOfPlay: false, wasControlled: true, netHits: 0,
    boardHits: 0, frameHits: 0, syncMesh() {} });
  const player = { position: v(x,0,z), direction: v(0,0,z > 0 ? 1 : -1), velocity: v(0,0,0), speed: 0 };
  return { ball, player };
}
function advance(ball, player, seconds, observe = () => {}) {
  for (let i=0; i < Math.round(seconds*120); i++) { ball.update(1/120, player); observe(ball); }
}

test('iç/dış ayak iki kale yönünde konuma göre karşıt ve kaleye dönük falso seçer', () => {
  assert.equal(chooseFinesseFoot(10,0,-1),'inside');
  assert.equal(chooseFinesseFoot(-10,0,-1),'outside');
  assert.equal(chooseFinesseFoot(-10,0,1),'inside');
  assert.equal(chooseFinesseFoot(10,0,1),'outside');
  const inside = kickParameters(v(0,0,-1), .7, 'finesse', 'inside');
  const outside = kickParameters(v(0,0,-1), .7, 'trivela', 'outside');
  assert.ok(inside.spin > 0 && outside.spin < 0);
  for (const [x,z] of [[10,-35],[-10,-35],[-10,35],[10,35]]) {
    const aim=shotAim(v(x,.11,z),v(0,0,Math.sign(z)));
    assert.equal(aim.foot, chooseFinesseFoot(x,aim.targetX,Math.sign(z)));
    const {ball,player}=simulation(x,.11,z);
    assert.ok(ball.kick(player,{type:aim.foot === 'inside'?'finesse':'trivela',power:.6,direction:player.direction,foot:aim.foot}));
    // Spin accelerates the ball toward the opening in both pitch halves.
    assert.ok(ball.spin * ball.velocity.z * (aim.targetX-x) > 0, `${x},${z}`);
    advance(ball,player,3);
    assert.equal(ball.scored,true,`${x},${z}: kale yardımı`);
  }
});

test('Blitz seçimi, ters ayak ve hafif yerden frikik şutu doğru ayrılır', () => {
  const base={base:'finesse',power:.65,blitz:true,foot:'inside',reverseFoot:false,freeKick:false,down:false};
  assert.equal(chargedShotType(base),'blitz');
  assert.equal(chargedShotType({...base,blitz:false}),'finesse');
  assert.equal(chargedShotType({...base,blitz:false,foot:'outside'}),'trivela');
  assert.equal(chargedShotType({...base,base:'shot',blitz:false,foot:'outside',reverseFoot:true}),'trivela');
  assert.equal(chargedShotType({...base,base:'chip'}),'chip');
  assert.equal(chargedShotType({...base,base:'shot',power:.25,freeKick:true,down:true}),'low');
  assert.equal(chargedShotType({...base,base:'shot',power:.5,freeKick:true}),'free_curve');
});

test('temas anı kombinasyonları ve güç eşikleri birbirine karışmaz', () => {
  const action=(power,delay=.12)=>({type:'shot',power,delay});
  assert.equal(contactShotType(action(.6),'KeyD',new Set(),false),'knuckle');
  assert.equal(contactShotType(action(.59,.25),'KeyD',new Set(),false),null);
  assert.equal(contactShotType(action(.7),'KeyC',new Set(['KeyC','ArrowRight']),false),'dipping');
  assert.equal(contactShotType(action(.81),'KeyC',new Set(['KeyC','ArrowRight']),false),null);
  assert.equal(contactShotType(action(.72),'KeyD',new Set(['ArrowLeft']),false),'rising');
  assert.equal(contactShotType(action(.70),'KeyD',new Set(['ArrowLeft']),false),null);
  assert.equal(contactShotType(action(1,.29),'KeyW',new Set(),true),'low');
  assert.equal(contactShotType(action(1,.29),'KeyD',new Set(),true),'low');
  assert.equal(contactShotType(action(.89,.29),'KeyW',new Set(),true),null);
});

test('Blitz iki yönde yatay kıvrılır, ters yönlere aynalanır ve üst köşeye yönelir; dalan şut farklıdır', () => {
  for (const side of [-1,1]) {
    const traces = {};
    for (const type of ['blitz','dipping']) {
      const {ball,player}=simulation();
      const direction=v(side,0,0);
      const options=shotPlacement(ball.position,direction,.65,type,-1,()=>.5);
      assert.ok(ball.kick(player,{type,power:.65,direction,shotOptions:options}));
      const initial=ball.velocity.clone(), spin=ball.spin;
      let maxCurve=0, late=null;
      for(let i=0;i<500&&!ball.scored&&!ball.outOfPlay;i++) {
        ball.update(1/120,player);
        const fraction=(ball.position.z+35.42)/(-52.5+35.42);
        const chord=.25+(options.targetX-.25)*fraction;
        maxCurve=Math.max(maxCurve,Math.abs(ball.position.x-chord));
        if(ball.position.z < -51) late=ball.velocity.clone();
      }
      assert.equal(ball.scored,true,type);
      traces[type]={initial,spin,maxCurve,late,pos:ball.position.clone()};
    }
    assert.ok(traces.blitz.initial.x*side > 0,'başlangıçta hedef tarafına yönelir');
    assert.ok(traces.blitz.late.x*side < 0,'sağa hedefte sağdan sola, solda tersine kıvrılmalı');
    assert.ok(traces.blitz.maxCurve > .8,'falso görünecek kadar yanal olmalı');
    assert.ok(traces.blitz.pos.x*side > 2.7 && traces.blitz.pos.y > 1.8,'üst köşe');
    assert.equal(traces.dipping.spin,0);
    assert.ok(traces.dipping.late.y < traces.blitz.late.y-1,'düşen şut inişte Blitz topundan daha aşağı yönelir');
  }
});

test('hedefli korner ortası alıcının bulunduğu konum ve yüksekliğe ulaşır', () => {
  for (const side of [-1,1]) {
    const target=v(side*2.1,1.35,-43.2);
    const pos=v(side*32,.11,-51.3), {ball,player}=simulation(...pos.toArray());
    const raw=targetedKickParameters(pos,target,'corner_cross',.7);
    assert.ok(raw.velocity.y>5);
    assert.ok(ball.kick(player,{type:'corner_cross',power:.7,direction:player.direction,target}));
    let minimum=Infinity,height=0;
    advance(ball,player,2.3,b=>{const d=Math.hypot(b.position.x-target.x,b.position.z-target.z);if(d<minimum){minimum=d;height=b.position.y;}});
    assert.ok(minimum<.15,`yatay hata: ${minimum}`);
    assert.ok(Math.abs(height-target.y)<.25,`yükseklik: ${height}`);
  }
});

test('havadan gelen top vole, bel hizası uçarak kafa, sırtı dönük röveşata ve seken yarım vole seçer', () => {
  const {ball,player}=simulation(0,1.3,-35.4);
  player.position.set(0,0,-34.4);
  Object.assign(ball,{wasControlled:false,kickCooldown:0,flightType:'training_cross',recentBounce:Infinity});
  ball.velocity.set(0,-2,3);
  assert.equal(aerialStrikePlan(ball,player,new Set())?.type,'volley');
  assert.equal(aerialStrikePlan(ball,player,new Set(['ShiftLeft','ArrowRight']))?.type,'diving_header');
  player.direction.set(0,0,1);
  assert.equal(aerialStrikePlan(ball,player,new Set(['KeyC','ArrowLeft']))?.type,'bicycle');
  player.direction.set(0,0,-1);
  assert.notEqual(aerialStrikePlan(ball,player,new Set(['KeyC','ArrowLeft']))?.type,'bicycle');
  ball.position.y=.25; ball.velocity.y=1; ball.recentBounce=.05;
  assert.equal(aerialStrikePlan(ball,player,new Set())?.type,'half_volley');
});

test('seçilen şut yönü farklı kale bölgelerine gider ve iki kale tarafında uygulanır', () => {
  for (const end of [-1,1]) for(const side of [-1,1]) {
    const {ball,player}=simulation(.25,.11,end*35.42);
    const direction=v(side,0,0);
    const options=shotPlacement(ball.position,direction,.6,'shot',end,()=>.5);
    assert.equal(options.goalEnd,end);
    assert.ok(ball.kick(player,{type:'shot',power:.6,direction,shotOptions:options}));
    for(let i=0;i<500&&!ball.scored&&!ball.outOfPlay;i++) ball.update(1/120,player);
    assert.equal(ball.scored,true,`${end},${side}`);
    assert.ok(ball.position.x*side>2.5,`${end},${side}: hedef tarafı`);
  }
});

test('yüksek güçte atışlar gol, direk ve dışarı sonuçlarını üretebilir', () => {
  let seed=9374;
  const rnd=()=>((seed=Math.imul(seed,1664525)+1013904223|0)>>>0)/2**32;
  const counts={goal:0,post:0,miss:0};
  for(let i=0;i<500;i++) {
    const {ball,player}=simulation();
    const direction=v(i%2?1:-1,0,0);
    const options=shotPlacement(ball.position,direction,1,'shot',-1,rnd);
    assert.ok(ball.kick(player,{type:'shot',power:1,direction,shotOptions:options}));
    for(let j=0;j<600&&!ball.scored&&!ball.outOfPlay;j++) ball.update(1/120,player);
    if(ball.frameHits) counts.post++;
    else if(ball.scored) counts.goal++;
    else counts.miss++;
  }
  assert.ok(counts.goal>100,JSON.stringify(counts));
  assert.ok(counts.post>20,JSON.stringify(counts));
  assert.ok(counts.miss>20,JSON.stringify(counts));
});

test('Blitz yardımcısı geniş açılarda bile sonlu hız ve seçilen tarafa uygun spin üretir', () => {
  for (const x of [-28,28]) for (const side of [-1,1]) {
    const {ball,player}=simulation(x,.11,-28);
    const direction=v(side,0,0), options=shotPlacement(ball.position,direction,.7,'blitz',-1,()=>.5);
    assert.ok(ball.kick(player,{type:'blitz',power:.7,direction,shotOptions:options}));
    assert.ok(ball.velocity.toArray().every(Number.isFinite));
    assert.ok(ball.spin*side>0,'negatif kaleye giderken sağa hedefte top sola kıvrılır');
    for(let i=0;i<800&&!ball.scored&&!ball.outOfPlay;i++) ball.update(1/120,player);
    assert.ok(ball.position.toArray().every(Number.isFinite));
  }
});

test('hedefli paslarda güç hız miktarını artırır fakat yönü korur', () => {
  for (const type of ['pass','through','short_pass','corner_cross','practice_cross']) {
    const start=v(30,.11,-48), target=type==='short_pass'?v(24,.11,-48):v(2.2,1.35,-43.2);
    const soft=targetedKickParameters(start,target,type,.2).velocity;
    const strong=targetedKickParameters(start,target,type,.8).velocity;
    const a=soft.clone().setY(0), b=strong.clone().setY(0);
    assert.ok(b.length()>a.length(),type);
    if (['pass','through','short_pass'].includes(type)) assert.ok(b.length()/a.length()<1.2,type);
    assert.ok(a.normalize().distanceTo(b.normalize())<1e-12,type);
  }
});

test('tüm özel şutlarda yerçekimi aynı kalır; dalma ve yükselme küçük hava kuvvetleridir', async () => {
  const { verticalAirAcceleration }=await import('../src/game/shots.js');
  assert.equal(verticalAirAcceleration('chip',25),0);
  assert.ok(verticalAirAcceleration('dipping',25)<0);
  assert.ok(verticalAirAcceleration('rising',25)>0);
  assert.ok(Math.abs(verticalAirAcceleration('dipping',25))<3);
  assert.ok(Math.abs(verticalAirAcceleration('rising',25))<3);
  for(const type of ['shot','chip','dipping','rising','blitz','panenka']) {
    const {ball,player}=simulation();
    const direction=v(0,0,-1), options=shotPlacement(ball.position,direction,.6,type,-1,()=>.5);
    assert.ok(ball.kick(player,{type,power:.6,direction,shotOptions:options}));
    assert.equal(ball.flightGravity,9.81,`${type} için fiziksel yerçekimi`);
  }
});
