import * as THREE from 'three';
import { makeAdvertisingTexture, makeGlowTexture, makePitchTexture } from './textures.js';
import {
  FIELD_WIDTH, FIELD_LENGTH, GOAL_HALF_WIDTH, GOAL_HEIGHT, GOAL_DEPTH, POST_RADIUS,
  BOARD_X, BOARD_Z, BOARD_BOTTOM, BOARD_TOP,
} from './dimensions.js';

function addBox(parent, material, w, h, d, x, y, z) {
  const box = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  box.position.set(x, y, z);
  box.receiveShadow = true;
  parent.add(box);
  return box;
}

function pipeBetween(group, from, to, radius, material) {
  const a = new THREE.Vector3(...from);
  const b = new THREE.Vector3(...to);
  const direction = b.clone().sub(a);
  const pipe = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, direction.length(), 8), material);
  pipe.position.copy(a).add(b).multiplyScalar(.5);
  pipe.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize());
  pipe.castShadow = true;
  group.add(pipe);
}

function addGoal(scene, end) {
  const goal = new THREE.Group();
  const z = end * FIELD_LENGTH / 2;
  const depth = end * GOAL_DEPTH;
  const half = GOAL_HALF_WIDTH;
  const height = GOAL_HEIGHT;
  const frame = new THREE.MeshStandardMaterial({ color: 0xe8eee5, roughness: .62, metalness: .12 });
  for (const x of [-half, half]) {
    pipeBetween(goal, [x, 0, z], [x, height, z], POST_RADIUS, frame);
    pipeBetween(goal, [x, height, z], [x, height, z + depth], .045, frame);
    pipeBetween(goal, [x, 0, z + depth], [x, height, z + depth], .04, frame);
    pipeBetween(goal, [x, .03, z], [x, .03, z + depth], .035, frame);
  }
  pipeBetween(goal, [-half, height, z], [half, height, z], POST_RADIUS, frame);
  pipeBetween(goal, [-half, height, z + depth], [half, height, z + depth], .04, frame);
  pipeBetween(goal, [-half, .03, z + depth], [half, .03, z + depth], .035, frame);

  const vertices = [];
  const line = (a, b) => vertices.push(...a, ...b);
  // Subdivide each strand at every intersection. The old two-endpoint lines
  // could only move at the frame and made impacts almost invisible.
  const grid = (columns, rows, position) => {
    for (let i = 0; i <= columns; i += 1) {
      for (let j = 0; j < rows; j += 1) line(position(i / columns, j / rows), position(i / columns, (j + 1) / rows));
    }
    for (let j = 0; j <= rows; j += 1) {
      for (let i = 0; i < columns; i += 1) line(position(i / columns, j / rows), position((i + 1) / columns, j / rows));
    }
  };
  grid(24, 10, (u, v) => [-half + u * half * 2, v * height, z + depth]);
  grid(24, 10, (u, v) => [-half + u * half * 2, height, z + v * depth]);
  for (const x of [-half, half]) grid(10, 10, (u, v) => [x, v * height, z + u * depth]);
  const netGeometry = new THREE.BufferGeometry();
  netGeometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  const net = new THREE.LineSegments(netGeometry, new THREE.LineBasicMaterial({ color: 0xe5f2dc, transparent: true, opacity: .45, depthWrite: false }));
  net.frustumCulled = false;
  goal.add(net);
  scene.add(goal);

  // A visual damped ripple accompanies the physical net collision. The mesh
  // and collider share the same dimensions, but this is not a cloth solver.
  const attribute = netGeometry.attributes.position;
  attribute.setUsage(THREE.DynamicDrawUsage);
  const rest = attribute.array.slice();
  const anchors = new Float32Array(rest.length);
  for (let i = 0; i < rest.length; i += 3) {
    const across = THREE.MathUtils.clamp((rest[i] + half) / (2 * half), 0, 1);
    const up = THREE.MathUtils.clamp(rest[i + 1] / height, 0, 1);
    const into = THREE.MathUtils.clamp((rest[i + 2] - z) / depth, 0, 1);
    anchors[i] = Math.sin(Math.PI * into) * Math.sin(Math.PI * up);
    anchors[i + 1] = Math.sin(Math.PI * across) * Math.sin(Math.PI * into);
    anchors[i + 2] = Math.sin(Math.PI * across) * Math.sin(Math.PI * up);
  }
  const impulses = [];
  let needsReset = false;
  let maxDisplacement = 0;
  return {
    hit(impact) {
      impulses.push({
        point: impact.point.clone(),
        normal: impact.normal.clone(),
        amplitude: THREE.MathUtils.clamp(impact.speed * .10, .28, 1.55),
        age: 0,
      });
      if (impulses.length > 4) impulses.shift();
    },
    update(dt) {
      if (!impulses.length) {
        if (needsReset) {
          attribute.array.set(rest);
          attribute.needsUpdate = true;
          needsReset = false;
        }
        return;
      }
      for (const impulse of impulses) {
        impulse.age += dt;
        impulse.wave = impulse.amplitude * Math.exp(-.85 * impulse.age) * Math.sin(14 * impulse.age);
      }
      while (impulses.length && impulses[0].age > 3.0) impulses.shift();
      maxDisplacement = 0;
      for (let i = 0; i < rest.length; i += 3) {
        let dx = 0, dy = 0, dz = 0;
        for (const impulse of impulses) {
          const x = rest[i] - impulse.point.x;
          const y = rest[i + 1] - impulse.point.y;
          const zz = rest[i + 2] - impulse.point.z;
          const falloff = Math.exp(-(x * x + y * y + zz * zz) / 8.0);
          const anchor = Math.abs(impulse.normal.z) > .5 ? anchors[i + 2]
            : Math.abs(impulse.normal.x) > .5 ? anchors[i] : anchors[i + 1];
          const wave = impulse.wave * falloff * anchor;
          dx += impulse.normal.x * wave;
          dy += impulse.normal.y * wave;
          dz += impulse.normal.z * wave;
        }
        maxDisplacement = Math.max(maxDisplacement, Math.hypot(dx, dy, dz));
        attribute.array[i] = rest[i] + dx;
        attribute.array[i + 1] = rest[i + 1] + dy;
        attribute.array[i + 2] = rest[i + 2] + dz;
      }
      attribute.needsUpdate = true;
      needsReset = true;
    },
    displacement() { return maxDisplacement; },
    reset() {
      impulses.length = 0;
      attribute.array.set(rest);
      attribute.needsUpdate = true;
      needsReset = false;
      maxDisplacement = 0;
    },
  };
}

function makeCornerFlag(scene, x, z) {
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(.025, .025, 1.45, 6), new THREE.MeshStandardMaterial({ color: 0xd8e4d5 }));
  pole.position.set(x, .725, z);
  scene.add(pole);
  const flag = new THREE.Mesh(new THREE.PlaneGeometry(.38, .24), new THREE.MeshBasicMaterial({ color: 0xc9f52f, side: THREE.DoubleSide }));
  flag.position.set(x + (x < 0 ? .19 : -.19), 1.3, z);
  flag.rotation.y = x < 0 ? -.25 : .25;
  scene.add(flag);
}

function addStands(scene) {
  const concrete = new THREE.MeshStandardMaterial({ color: 0x172521, roughness: .95 });
  const roof = new THREE.MeshStandardMaterial({ color: 0x101b1b, roughness: .75, metalness: .24 });
  const edge = new THREE.MeshStandardMaterial({ color: 0x314541, roughness: .8, metalness: .1 });

  // Lower concrete plinth and the roof surround the pitch. Crowd is an original
  // generated backdrop, intentionally used as a replaceable early-stage asset.
  addBox(scene, concrete, 113, 2.6, 5, 0, 1.2, -66.7);
  addBox(scene, concrete, 113, 2.6, 5, 0, 1.2, 66.7);
  addBox(scene, concrete, 5, 2.6, 133, -50.5, 1.2, 0);
  addBox(scene, concrete, 5, 2.6, 133, 50.5, 1.2, 0);

  const texture = new THREE.TextureLoader().load('/assets/stadium-crowd.png');
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.repeat.set(2.7, 1);
  texture.anisotropy = 4;
  const crowdMaterial = new THREE.MeshBasicMaterial({ map: texture, color: 0xc4d3d1, side: THREE.DoubleSide });
  const wall = (w, x, z, rotationY) => {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, 18), crowdMaterial);
    mesh.position.set(x, 11.5, z);
    mesh.rotation.y = rotationY;
    scene.add(mesh);
  };
  wall(112, 0, -64.2, 0);
  wall(112, 0, 64.2, Math.PI);
  wall(128, -48, 0, Math.PI / 2);
  wall(128, 48, 0, -Math.PI / 2);

  addBox(scene, roof, 114, 1.2, 9, 0, 21.1, -65);
  addBox(scene, roof, 114, 1.2, 9, 0, 21.1, 65);
  addBox(scene, roof, 9, 1.2, 130, -49, 21.1, 0);
  addBox(scene, roof, 9, 1.2, 130, 49, 21.1, 0);
  addBox(scene, edge, 112, .22, .38, 0, 19.9, -62.5);
  addBox(scene, edge, 112, .22, .38, 0, 19.9, 62.5);
  addBox(scene, edge, .38, .22, 126, -46.5, 19.9, 0);
  addBox(scene, edge, .38, .22, 126, 46.5, 19.9, 0);

  // Stadium lighting is deliberately restrained so gameplay remains readable.
  const lamps = new THREE.MeshBasicMaterial({ color: 0xd8ffeb });
  const glowTexture = makeGlowTexture();
  const glowMat = new THREE.SpriteMaterial({ map: glowTexture, color: 0xd9ffed, transparent: true, opacity: .5, blending: THREE.AdditiveBlending, depthWrite: false });
  for (const z of [-62.15, 62.15]) {
    for (let x = -40; x <= 40; x += 10) {
      addBox(scene, lamps, 3.2, .22, .22, x, 19.75, z);
      const glow = new THREE.Sprite(glowMat);
      glow.position.set(x, 19.75, z + (z < 0 ? .3 : -.3));
      glow.scale.set(4.5, 4.5, 1);
      scene.add(glow);
    }
  }
  for (const x of [-46.1, 46.1]) {
    for (let z = -50; z <= 50; z += 10) {
      addBox(scene, lamps, .22, .22, 3.2, x, 19.75, z);
    }
  }
}

function addBoards(scene) {
  const map = makeAdvertisingTexture();
  map.wrapS = THREE.RepeatWrapping;
  map.repeat.x = 1.7;
  const material = new THREE.MeshBasicMaterial({ map, color: 0xb9d0bb, side: THREE.DoubleSide });
  const board = (w, x, z, rotation) => {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, BOARD_TOP - BOARD_BOTTOM), material);
    mesh.position.set(x, (BOARD_TOP + BOARD_BOTTOM) / 2, z);
    mesh.rotation.y = rotation;
    scene.add(mesh);
    return mesh;
  };
  board(80, 0, -BOARD_Z, 0);
  board(80, 0, BOARD_Z, Math.PI);
  board(BOARD_Z * 2, -BOARD_X, 0, Math.PI / 2);
  board(BOARD_Z * 2, BOARD_X, 0, -Math.PI / 2);
}

export function createStadium(scene, renderer) {
  const environment = new THREE.Group();
  scene.add(environment);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(102, 134), new THREE.MeshStandardMaterial({ color: 0x173d2b, roughness: 1 }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -.04;
  floor.receiveShadow = true;
  environment.add(floor);

  const pitch = new THREE.Mesh(
    new THREE.PlaneGeometry(FIELD_WIDTH, FIELD_LENGTH),
    new THREE.MeshStandardMaterial({ map: makePitchTexture(renderer.capabilities.getMaxAnisotropy()), roughness: 1, metalness: 0 })
  );
  pitch.rotation.x = -Math.PI / 2;
  pitch.position.y = 0;
  pitch.receiveShadow = true;
  environment.add(pitch);

  addStands(environment);
  addBoards(environment);
  const nets = { '-1': addGoal(environment, -1), '1': addGoal(environment, 1) };
  for (const x of [-FIELD_WIDTH / 2, FIELD_WIDTH / 2]) {
    for (const z of [-FIELD_LENGTH / 2, FIELD_LENGTH / 2]) makeCornerFlag(environment, x, z);
  }
  return {
    environment,
    hitNet(impact) { nets[String(impact.end)]?.hit(impact); },
    update(dt) { nets['-1'].update(dt); nets['1'].update(dt); },
    netDisplacement() { return Math.max(nets['-1'].displacement(), nets['1'].displacement()); },
    reset() { nets['-1'].reset(); nets['1'].reset(); },
  };
}
