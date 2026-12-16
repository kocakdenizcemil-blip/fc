import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { automaticPovView, approachAngle, wrapAngle } from '../src/game/cameras.js';

const v = (x, y, z) => new THREE.Vector3(x, y, z);

function projected(view, point, aspect = 16 / 9) {
  const camera = new THREE.PerspectiveCamera(view.fov, aspect, .04, 300);
  camera.position.copy(view.eye);
  const forward = v(-Math.sin(view.yaw) * Math.cos(view.pitch), Math.sin(view.pitch),
    -Math.cos(view.yaw) * Math.cos(view.pitch));
  camera.lookAt(view.eye.clone().add(forward));
  camera.updateMatrixWorld(true);
  return point.clone().project(camera);
}

function inside(point) {
  return Math.abs(point.x) < .97 && Math.abs(point.y) < .97 && point.z >= -1 && point.z < 1;
}

test('otomatik POV her iki yarı sahada normal kontrolde hem topu hem kaleyi çerçeveler', () => {
  for (const x of [-30, -15, 0, 15, 30]) for (const z of [-47, -34, -10, 1, 20]) {
    const player = { position: v(x, 0, z), direction: v(0, 0, z > 0 ? 1 : -1), phase: 0, speed: 0 };
    const forward = v(0, 0, z > 0 ? 52.5 : -52.5).sub(player.position).normalize();
    player.direction.copy(forward);
    const ball = { position: player.position.clone().addScaledVector(forward, .96)
      .addScaledVector(v(-forward.z, 0, forward.x), .25).setY(.11), velocity: v(0, 0, 0), scored: false };
    const view = automaticPovView(player, ball, false);
    assert.ok(view.fov >= 98 && view.fov <= 125);
    assert.ok(inside(projected(view, ball.position)), `top görünmüyor: ${x}, ${z}`);
    assert.ok(inside(projected(view, view.goal)), `kale görünmüyor: ${x}, ${z}`);
  }
});

test('POV vuruş sonrası başını kaldırarak topu izler; kale odağı oyuncunun yarısına bağlıdır', () => {
  const player = { position: v(0, 0, -34.4), direction: v(0, 0, -1), phase: 0, speed: 0 };
  const ball = { position: v(.25, .11, -35.42), velocity: v(0, 0, 0), scored: false };
  const atFoot = automaticPovView(player, ball, false);
  ball.position.set(.1, 1.1, -43);
  ball.velocity.set(0, 2, -22);
  const flight = automaticPovView(player, ball, true);
  assert.ok(flight.pitch > atFoot.pitch + .4);
  assert.ok(inside(projected(flight, ball.position)));
  assert.ok(inside(projected(flight, flight.goal)));
  ball.position.set(0, .11, 8);
  assert.equal(automaticPovView(player, ball, true).goal.z, -52.5);
});

test('otomatik kamera açısı artı/eksi pi sınırından kısa yoldan döner', () => {
  const after = approachAngle(Math.PI - .05, -Math.PI + .05, .5);
  assert.ok(Math.abs(wrapAngle(after - Math.PI)) < 1e-9);
  assert.ok(Math.abs(wrapAngle((Math.PI - .05) - (-Math.PI + .05))) < .11);
});

test('maçın kendi yarısında POV yine rakip kaleyi hedefler', () => {
  const player={position:v(0,0,20),direction:v(0,0,-1),phase:0,speed:0};
  const ball={position:v(.25,.11,19),velocity:v(0,0,0),scored:false};
  assert.equal(automaticPovView(player,ball,false,16/9,-1).goal.z,-52.5);
});

test('geniş yayın kamerasında orta saha ve kalenin bulunduğu yarı yaklaşık kadrajdadır', async () => {
  const { broadcastView } = await import('../src/game/cameras.js');
  function projectView(view, point, aspect=16/9) {
    const camera = new THREE.PerspectiveCamera(view.fov,aspect,.04,300);
    camera.position.copy(view.eye);camera.lookAt(view.look);camera.updateMatrixWorld(true);
    return point.clone().project(camera);
  }
  for (const end of [-1,1]) {
    const focus=v(0,0,end*34.4), view=broadcastView(focus);
    assert.ok(view.eye.y>=30 && view.eye.x<44.5, 'stadyum duvarının önünde ve yüksekte');
    for(const point of [v(0,0,0),v(0,1.2,end*52.5),focus]) {
      assert.ok(inside(projectView(view,point)),`${end}: yarı saha veya oyuncu görünmüyor`);
    }
  }
  for(const x of [-32,-20,0,20,32]) {
    const focus=v(x,0,0),view=broadcastView(focus);
    assert.ok(inside(projectView(view,focus)),`yan çizgide oyuncu kadrajda değil: ${x}`);
  }
});

test('frikik kamerası oyuncunun arkasından top, baraj ve iki direği görür', async () => {
  const { freeKickView } = await import('../src/game/cameras.js');
  const { directionFromArrows } = await import('../src/game/controls.js');
  function projectedFree(view,point,aspect) {
    const cam=new THREE.PerspectiveCamera(view.fov,aspect,.04,300);
    cam.position.copy(view.eye);cam.lookAt(view.look);cam.updateMatrixWorld(true);
    return point.clone().project(cam);
  }
  for(const aspect of [.5, .5625, .7, 1, 4/3, 1.6, 16/9]) for(const x of [-30,-15,0,4.25,15,30]) for(const z of [-49,-35,-5]) {
    const anchor=v(x,.11,z),ball={position:anchor.clone()},view=freeKickView(anchor,ball,aspect);
    const kicker=anchor.clone().addScaledVector(view.forward,-1.02).addScaledVector(view.right,-.48).setY(1);
    const runup=anchor.clone().addScaledVector(view.forward,-3.75).addScaledVector(view.right,-1.05);
    const wall=anchor.clone().addScaledVector(view.forward,Math.min(9.15,Math.max(3,view.goal.distanceTo(anchor)*.55))).setY(1);
    for(const point of [anchor,kicker,runup.clone().setY(0),runup.clone().setY(1.9),wall,view.goal.clone().setY(1.18),v(-3.66,2.44,-52.5),v(3.66,2.44,-52.5)]) {
      assert.ok(inside(projectedFree(view,point,aspect)),`eksik kadraj ${aspect}/${x}/${z}: ${point.toArray()}`);
    }
    assert.ok(view.eye.clone().sub(anchor).dot(view.forward)<-7.5,'kamera topun arkasında olmalı');
    assert.ok(Math.abs(view.eye.x)<44 && Math.abs(view.eye.z)<60,'kamera stadyum duvarı dışında değil');
    const yaw=Math.atan2(-view.forward.x,-view.forward.z);
    const up=directionFromArrows(new Set(['ArrowUp']),'pov',yaw);
    const right=directionFromArrows(new Set(['ArrowRight']),'pov',yaw);
    assert.ok(up.dot(view.forward)>.999);assert.ok(right.dot(view.right)>.999);
    const follow=freeKickView(anchor,ball,aspect,-1,8);
    if (view.goal.distanceTo(anchor)>11) assert.ok(follow.eye.clone().sub(view.eye).dot(view.forward)>5);
  }
});
