import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Ball, BALL_RADIUS, START_BALL, kickParameters } from '../src/game/ball.js';
import { Player, PLAYER_START } from '../src/game/player.js';
import {
  GOAL_Z, GOAL_DEPTH, GOAL_HALF_WIDTH, GOAL_HEIGHT, BOARD_X, BOARD_Z, STADIUM_X, STADIUM_Z, STADIUM_TOP,
} from '../src/game/dimensions.js';

function makeSimulation() {
  const ball = Object.create(Ball.prototype);
  Object.assign(ball, {
    radius: BALL_RADIUS,
    position: new THREE.Vector3(...START_BALL),
    velocity: new THREE.Vector3(),
    spin: 0,
    kickCooldown: 0,
    scored: false,
    scoredEnd: 0,
    outOfPlay: false,
    wasControlled: true,
    netImpact: null,
    netHits: 0,
    boardHits: 0,
    frameHits: 0,
    syncMesh() {},
  });
  const player = {
    position: new THREE.Vector3(...PLAYER_START),
    direction: new THREE.Vector3(0, 0, -1),
    velocity: new THREE.Vector3(),
    speed: 0,
  };
  return { ball, player };
}

function advance(ball, player, seconds, direction = null, observe = () => {}) {
  const events = [];
  let peak = ball.position.y;
  for (let i = 0; i < Math.round(seconds * 120); i += 1) {
    const event = ball.update(1 / 120, player, direction);
    if (event) events.push(event);
    peak = Math.max(peak, ball.position.y);
    observe(ball);
  }
  return { events, peak };
}

test('güç artınca şut daha hızlı ve daha yüksek olur', () => {
  const dir = new THREE.Vector3(0, 0, -1);
  const low = kickParameters(dir, .2, 'shot');
  const full = kickParameters(dir, 1, 'shot');
  assert.ok(full.velocity.y > low.velocity.y + 3);
  assert.ok(full.velocity.length() > low.velocity.length());
});

test('ham vuruş parametreleri verilen yönü korur (asistandan önce)', () => {
  const left = kickParameters(new THREE.Vector3(-1, 0, 0), .7, 'shot');
  const right = kickParameters(new THREE.Vector3(1, 0, 0), .7, 'shot');
  const back = kickParameters(new THREE.Vector3(0, 0, 1), .7, 'shot');
  assert.ok(left.velocity.x < -20 && Math.abs(left.velocity.z) < .001);
  assert.ok(right.velocity.x > 20 && Math.abs(right.velocity.z) < .001);
  assert.ok(back.velocity.z > 20);
});

test('pas, ara pası, orta ve plase farklı vuruşlar üretir', () => {
  const dir = new THREE.Vector3(0, 0, -1);
  const pass = kickParameters(dir, .55, 'pass');
  const through = kickParameters(dir, .7, 'through');
  const cross = kickParameters(dir, .75, 'cross');
  const finesse = kickParameters(dir, .7, 'finesse');
  assert.ok(Math.abs(through.velocity.z) > Math.abs(pass.velocity.z));
  assert.ok(cross.velocity.y > 6 && pass.velocity.y < .2);
  assert.ok(Math.abs(finesse.spin) > .5);
  assert.equal(pass.spin, 0);
});

test('tam güçlü şut yükselir, gol olur, fileden seker ve dışarı kaçmaz', () => {
  const { ball, player } = makeSimulation();
  assert.equal(ball.kick(player, { power: 1, direction: player.direction, type: 'shot' }), true);
  let stayedInside = true;
  let bouncedBack = false;
  const result = advance(ball, player, 3, null, (b) => {
    if (b.scored) {
      stayedInside &&= b.position.z <= GOAL_Z - BALL_RADIUS + 1e-6;
      stayedInside &&= b.position.z >= GOAL_Z - GOAL_DEPTH + BALL_RADIUS - 1e-6;
      if (b.netHits && b.velocity.z > .2) bouncedBack = true;
    }
  });
  assert.ok(result.peak > 1.8, `yükseklik: ${result.peak}`);
  assert.deepEqual(result.events, ['goal']);
  assert.ok(ball.netHits >= 1, 'arka fileye temas edilmedi');
  assert.ok(bouncedBack, 'fileden geri sekme görülmedi');
  assert.ok(stayedInside, 'gol sonrası top fileden veya kale ağzından çıktı');
});

test('iki kalede de gol ve file çarpışması çalışır', () => {
  for (const end of [-1, 1]) {
    const { ball, player } = makeSimulation();
    player.position.set(0, 0, end * 34.4);
    player.direction.set(0, 0, end);
    ball.position.set(.25, BALL_RADIUS, end * 35.42);
    ball.kick(player, { power: 1, direction: player.direction, type: 'shot' });
    const result = advance(ball, player, 2);
    assert.deepEqual(result.events, ['goal']);
    assert.equal(ball.scoredEnd, end);
    assert.ok(ball.netHits >= 1, `${end} tarafındaki fileye temas yok`);
  }
});

test('hızlı top direği veya üst direği atlayıp geçmez', () => {
  for (const where of ['post', 'bar']) {
    const { ball, player } = makeSimulation();
    ball.position.set(where === 'post' ? GOAL_HALF_WIDTH : 0, where === 'post' ? .8 : GOAL_HEIGHT, GOAL_Z + .32);
    ball.velocity.set(0, 0, -50);
    ball.kickCooldown = 1;
    ball.wasControlled = false;
    advance(ball, player, .025);
    assert.ok(ball.frameHits >= 1, `${where}: temas algılanmadı`);
    assert.ok(ball.velocity.z > 0, `${where}: top geri sekmedi`);
    assert.equal(ball.scored, false);
  }
});

test('file yanına dışarıdan ve tavana yukarıdan gelen top da seker', () => {
  const side = makeSimulation();
  side.ball.position.set(GOAL_HALF_WIDTH + .25, .7, GOAL_Z - 1);
  side.ball.velocity.set(-45, 0, 0);
  side.ball.wasControlled = false;
  advance(side.ball, side.player, 1 / 120);
  assert.equal(side.ball.netHits, 1);
  assert.ok(side.ball.velocity.x > 0);
  assert.ok(side.ball.position.x >= GOAL_HALF_WIDTH + BALL_RADIUS - 1e-6);

  const roof = makeSimulation();
  roof.ball.position.set(0, GOAL_HEIGHT + .25, GOAL_Z - 1);
  roof.ball.velocity.set(0, -45, 0);
  roof.ball.wasControlled = false;
  advance(roof.ball, roof.player, 1 / 120);
  assert.equal(roof.ball.netHits, 1);
  assert.ok(roof.ball.velocity.y > 0);
});

test('iki kalenin arka, yan ve üst filesi iki taraftan çarpışır', () => {
  for (const end of [-1, 1]) {
    const front = end * -GOAL_Z;
    const cases = [
      { position: [0, .8, front + end * (GOAL_DEPTH + .3)], velocity: [0, 0, -end * 45], axis: 'z', sign: end },
      { position: [0, GOAL_HEIGHT - .3, front + end], velocity: [0, 45, 0], axis: 'y', sign: -1 },
      { position: [GOAL_HALF_WIDTH - .3, .8, front + end], velocity: [45, 0, 0], axis: 'x', sign: -1 },
      { position: [-GOAL_HALF_WIDTH - .3, .8, front + end], velocity: [45, 0, 0], axis: 'x', sign: -1 },
    ];
    for (const example of cases) {
      const { ball, player } = makeSimulation();
      ball.position.set(...example.position);
      ball.velocity.set(...example.velocity);
      ball.wasControlled = false;
      advance(ball, player, 1 / 120);
      assert.ok(ball.netHits >= 1, `${end} / ${example.axis}: file teması yok`);
      assert.ok(ball.velocity[example.axis] * example.sign > 0, `${end} / ${example.axis}: geri sekmedi`);
    }
  }
});

test('serbest top file köşesinde aynı karede iki yüzeye çarpar', () => {
  for (const end of [-1, 1]) {
    const { ball, player } = makeSimulation();
    const front = end * -GOAL_Z;
    ball.position.set(GOAL_HALF_WIDTH - .3, .8, front + end * (GOAL_DEPTH - .3));
    ball.velocity.set(30, 0, end * 30);
    ball.wasControlled = false;
    advance(ball, player, 1 / 120);
    assert.ok(ball.netHits >= 2, `${end}: iki file yüzüne temas bekleniyordu`);
    assert.ok(ball.velocity.x < 0);
    assert.ok(ball.velocity.z * end < 0);
    assert.ok(ball.position.x <= GOAL_HALF_WIDTH - BALL_RADIUS + .0001);
    assert.ok((ball.position.z - front) * end <= GOAL_DEPTH - BALL_RADIUS + .0001);
  }
});

test('dört yöndeki reklam tabelalarında top geri seker', () => {
  for (const axis of ['x', 'z']) for (const sign of [-1, 1]) {
    const { ball, player } = makeSimulation();
    ball.position.set(axis === 'x' ? sign * (BOARD_X - .3) : 8, BALL_RADIUS, axis === 'z' ? sign * (BOARD_Z - .3) : 0);
    ball.velocity.set(axis === 'x' ? sign * 30 : 0, 0, axis === 'z' ? sign * 30 : 0);
    ball.wasControlled = false;
    ball.kickCooldown = 1;
    advance(ball, player, .025);
    assert.equal(ball.boardHits, 1, `${axis} / ${sign} tabelası`);
    assert.ok(ball.velocity[axis] * sign < 0, `${axis} / ${sign} yönünde geri sekmedi`);
  }
});

test('tabelaya dış taraftan dönen top da tabelayı geçmez', () => {
  for (const axis of ['x', 'z']) for (const sign of [-1, 1]) {
    const { ball, player } = makeSimulation();
    ball.position.set(axis === 'x' ? sign * (BOARD_X + .3) : 8, BALL_RADIUS, axis === 'z' ? sign * (BOARD_Z + .3) : 0);
    ball.velocity.set(axis === 'x' ? -sign * 30 : 0, 0, axis === 'z' ? -sign * 30 : 0);
    ball.wasControlled = false;
    advance(ball, player, .025);
    assert.equal(ball.boardHits, 1, `${axis} / ${sign} dış yüz`);
    assert.ok(ball.velocity[axis] * sign > 0);
  }
});

test('file köşesi ve üst direkteki eşzamanlı temaslardan sonra gol içeride kalır', () => {
  const scenarios = [
    { end: 1, position: [.852, 1.647, 51.9], velocity: [-32.919, 10.261, 20.466] },
    { end: -1, position: [.015, .756, -51.9], velocity: [-1.794, 10.148, -50.753] },
    { end: -1, position: [2.269, 2.201, -51.9], velocity: [-29.337, -11.073, -13.648] },
  ];
  for (const scenario of scenarios) {
    const { ball, player } = makeSimulation();
    ball.position.set(...scenario.position);
    ball.velocity.set(...scenario.velocity);
    ball.wasControlled = false;
    let scored = false;
    advance(ball, player, 2, null, (b) => {
      if (!b.scored) return;
      scored = true;
      const depth = (b.position.z - scenario.end * -GOAL_Z) * scenario.end;
      assert.ok(depth >= BALL_RADIUS - 1e-6 && depth <= GOAL_DEPTH - BALL_RADIUS + 1e-6, `derinlik ${depth}`);
      assert.ok(Math.abs(b.position.x) <= GOAL_HALF_WIDTH - BALL_RADIUS + 1e-6, `x ${b.position.x}`);
      assert.ok(b.position.y <= GOAL_HEIGHT - BALL_RADIUS + 1e-6, `y ${b.position.y}`);
    });
    assert.ok(scored, 'örnek gol olmadı');
    assert.ok(ball.netHits > 0, 'file teması algılanmadı');
  }
});

test('tabelanın üstünden giden yüksek top görünmez duvara çarpmaz', () => {
  const { ball, player } = makeSimulation();
  ball.position.set(BOARD_X - .3, 2.2, 0);
  ball.velocity.set(30, 0, 0);
  ball.wasControlled = false;
  advance(ball, player, .025);
  assert.equal(ball.boardHits, 0);
  assert.ok(ball.position.x > BOARD_X);
});

test('depar ve ani dönüşte top hızla oyuncunun yeni yönüne gelir', () => {
  const { ball, player } = makeSimulation();
  player.group = { rotation: { y: 0 } };
  player.face = Player.prototype.face;
  player.updateAnimation = () => {};
  const forward = new THREE.Vector3(0, 0, -1);
  let maxDistance = 0;
  for (let i = 0; i < 150; i += 1) {
    Player.prototype.update.call(player, 1 / 120, 0, -1, true, false);
    ball.update(1 / 120, player, forward);
    maxDistance = Math.max(maxDistance, ball.distanceFrom(player));
  }
  assert.ok(maxDistance < 1.45, `depar mesafesi: ${maxDistance}`);
  const right = new THREE.Vector3(1, 0, 0);
  for (let i = 0; i < 18; i += 1) {
    Player.prototype.update.call(player, 1 / 120, 1, 0, true, false);
    ball.update(1 / 120, player, right);
  }
  assert.ok(ball.position.x - player.position.x > .55, 'top yeni yöne zamanında gelemedi');
  assert.ok(ball.distanceFrom(player) < 1.35);
  assert.ok(ball.canKick(player));
});

test('uzaktaki topa şut çekilemez ve serbest top zeminde yavaşlar', () => {
  const { ball, player } = makeSimulation();
  ball.position.x = 8;
  assert.equal(ball.kick(player, { power: 1, direction: player.direction, type: 'shot' }), false);
  ball.velocity.set(3, 3, 0);
  ball.kickCooldown = 5;
  ball.wasControlled = false;
  advance(ball, player, 3);
  assert.ok(ball.position.y >= BALL_RADIUS);
  assert.ok(ball.velocity.x < 3);
});

test('sabitleştirilmiş eski hedef çözümü iki kalede geometri stresini karşılar', () => {
  let seed = 435;
  const random = () => ((seed = Math.imul(seed, 1664525) + 1013904223 | 0) >>> 0) / 2 ** 32;
  const shots = [];
  for (let i = 0; i < 500; i++) {
    shots.push({ x: (random() * 2 - 1) * 32, z: (random() * 2 - 1) * 51,
      y: BALL_RADIUS + random() * .4, dx: random() * 2 - 1, dz: random() * 2 - 1,
      vx: (random() * 2 - 1) * 7, vz: (random() * 2 - 1) * 7,
      type: random() < .5 ? 'shot' : 'finesse', power: random() });
  }
  // Difficult near-goal-line angles exercise the special curved corner route.
  for (const end of [-1, 1]) for (const x of [-33, -17, -4.5, 4.5, 17, 33])
    for (const distance of [.01, .1, .35, 1, 2]) for (const type of ['shot', 'finesse'])
      for (const power of [.12, .6, 1]) shots.push({ x, z: end * (52.5 - distance), y: BALL_RADIUS,
        dx: Math.sign(x), dz: -end, vx: 0, vz: 0, type, power });
  // Very close to the goal mouth, target the existing opening rather than
  // sending the ball sideways along the line under inherited player momentum.
  for (const end of [-1, 1]) for (const x of [-3.4, -3, -2, 0, 2, 3, 3.4])
    for (const distance of [.001, .03, .5]) for (const type of ['shot', 'finesse'])
      shots.push({ x, z: end * (52.5 - distance), y: .4, dx: -Math.sign(x), dz: -end,
        vx: -6, vz: -end * 6, type, power: .95 });
  for (const shot of shots) {
    const { ball, player } = makeSimulation();
    ball.position.set(shot.x, shot.y, shot.z);
    player.position.set(shot.x, 0, shot.z);
    player.velocity.set(shot.vx, 0, shot.vz);
    const direction = new THREE.Vector3(shot.dx, 0, shot.dz).normalize();
    assert.equal(ball.kick(player, { type: shot.type, power: shot.power, direction }), true);
    for (let t = 0; t < 1200 && !ball.scored; t++) ball.update(1 / 120, player);
    assert.equal(ball.scored, true, JSON.stringify(shot));
    assert.ok(Math.abs(ball.position.x) < GOAL_HALF_WIDTH - BALL_RADIUS + .001);
  }
});

test('alıcısı belirtilmeyen ham pas/orta parametreleri verilen yönü korur', () => {
  for (const type of ['pass', 'through', 'cross']) {
    const { ball, player } = makeSimulation();
    ball.kick(player, { type, power: .7, direction: new THREE.Vector3(1, 0, 0) });
    assert.equal(ball.assistedGoal, 0);
    assert.ok(ball.velocity.x > 10);
    assert.ok(Math.abs(ball.velocity.z) < .001);
  }
});

test('yüksek top dört yönde stadyum duvarlarından geri döner', () => {
  for (const axis of ['x', 'z']) for (const sign of [-1, 1]) {
    const { ball, player } = makeSimulation();
    const wall = axis === 'x' ? STADIUM_X : STADIUM_Z;
    ball.position.set(axis === 'x' ? sign * (wall - .25) : 0, 5, axis === 'z' ? sign * (wall - .25) : 0);
    ball.velocity.set(axis === 'x' ? sign * 45 : 0, 2, axis === 'z' ? sign * 45 : 0);
    ball.wasControlled = false;
    advance(ball, player, 2 / 120);
    assert.ok(Math.abs(ball.position[axis]) <= wall - BALL_RADIUS + 1e-6);
    assert.ok(ball.velocity[axis] * sign < 0, `${axis} ${sign}: top geri dönmedi`);
    assert.ok(ball.stadiumHits >= 1);
  }
});

test('koşu bırakıldığında kontrollü top oyuncudan kaçmadan durur', () => {
  const { ball, player } = makeSimulation();
  Object.assign(player, { group: { rotation: { y: 0 } }, face: Player.prototype.face, updateAnimation() {} });
  const forward = new THREE.Vector3(0, 0, -1);
  for (let i = 0; i < 120; i++) {
    Player.prototype.update.call(player, 1 / 120, 0, -1, true, false);
    ball.update(1 / 120, player, forward);
  }
  const distanceAtRelease = ball.distanceFrom(player);
  for (let i = 0; i < 120; i++) {
    Player.prototype.update.call(player, 1 / 120, 0, 0, false, false);
    ball.update(1 / 120, player, player.direction);
  }
  assert.ok(ball.distanceFrom(player) < Math.max(1.1, distanceAtRelease + .15));
  assert.ok(Math.hypot(ball.velocity.x, ball.velocity.z) < .05);
});

test('gelen top C tipi kontrolde tutulur, Shift tipi sahte bırakmada geçer', () => {
  for (const mode of ['control', 'dummy']) {
    const { ball, player } = makeSimulation();
    ball.position.set(0, BALL_RADIUS, player.position.z - 1);
    ball.velocity.set(0, 0, 6);
    ball.wasControlled = false;
    assert.equal(ball.receive(player, mode), true);
    if (mode === 'control') {
      assert.ok(ball.velocity.z < 2);
      assert.equal(ball.wasControlled, true);
      advance(ball, player, .5, player.direction);
      assert.ok(ball.distanceFrom(player) < 1.4);
    } else {
      assert.equal(ball.velocity.z, 6);
      assert.equal(ball.wasControlled, false);
      assert.equal(ball.receive(player, mode), false, 'aynı top tekrar karşılanmamalı');
      advance(ball, player, .45, player.direction);
      assert.ok(ball.position.z > player.position.z, 'top oyuncunun arkasına geçmedi');
      assert.equal(ball.wasControlled, false);
    }
  }
  const { ball, player } = makeSimulation();
  ball.position.set(0, BALL_RADIUS, player.position.z - 1);
  ball.velocity.set(0, 0, -6);
  ball.wasControlled = false;
  assert.equal(ball.receive(player, 'control'), false, 'uzaklaşan top karşılanmamalı');
});

test('yavaş gelen topta sahte bırakma yaklaşma boyunca topu geri yakalamaz', () => {
  const { ball, player } = makeSimulation();
  ball.position.set(0, BALL_RADIUS, player.position.z - 1);
  ball.velocity.set(0, 0, 1.4);
  ball.wasControlled = false;
  assert.equal(ball.receive(player, 'dummy'), true);
  advance(ball, player, .9, player.direction);
  assert.ok(ball.position.z < player.position.z, 'henüz oyuncuyu geçmemeli');
  assert.equal(ball.wasControlled, false);
  assert.equal(ball.dummyBypass, true);
  assert.equal(ball.receive(player, 'dummy'), false);
});

test('gelen topu tutarken ayağa ani 16 m/s düzeltme uygulanmaz', () => {
  const { ball, player } = makeSimulation();
  ball.position.set(-1.4, BALL_RADIUS, player.position.z);
  ball.velocity.set(3, 0, 0);
  ball.wasControlled = false;
  assert.equal(ball.receive(player, 'control'), true);
  ball.update(1 / 120, player, player.direction);
  assert.ok(Math.hypot(ball.velocity.x, ball.velocity.z) <= 3.51);
});

test('çok yüksek seken top çatı emniyet sınırında geri döner', () => {
  const { ball, player } = makeSimulation();
  ball.position.set(0, STADIUM_TOP - .25, 0);
  ball.velocity.set(0, 45, 0);
  ball.wasControlled = false;
  advance(ball, player, 2 / 120);
  assert.ok(ball.position.y <= STADIUM_TOP - BALL_RADIUS + 1e-6);
  assert.ok(ball.velocity.y < 0);
  assert.ok(ball.stadiumHits >= 1);
});

test('çimden sekme düşey enerjiyi azaltır, yatay hızı da biraz sönümler', () => {
  const {ball,player}=makeSimulation();
  ball.position.set(0,1.1,-20);ball.velocity.set(6,-2,0);ball.wasControlled=false;ball.kickCooldown=1;
  let impact=null;
  for(let i=0;i<240;i++){
    const previousY=ball.position.y, before=ball.velocity.clone();
    ball.update(1/120,player);
    if(previousY>.11 && ball.position.y===.11 && ball.velocity.y>.1){impact={before,after:ball.velocity.clone()};break;}
  }
  assert.ok(impact,'çim teması olmalı');
  const incoming=Math.abs(impact.before.y-9.81/120);
  assert.ok(Math.abs(impact.after.y/incoming-.52)<.02,'top elastik olmayan biçimde seker');
  assert.ok(impact.after.x<impact.before.x*.96,'çim temasında yatay enerji azalır');
});
