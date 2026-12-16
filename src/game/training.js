import * as THREE from 'three';

// A switchable, stationary mannequin makes the nutmeg gesture testable before
// AI opponents exist. It is not an opponent or a collision/defending system.
export function createTrainingDummy(scene) {
  const group = new THREE.Group();
  const kit = new THREE.MeshStandardMaterial({ color: 0xbd4b3b, roughness: .9 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x252b2a, roughness: .92 });
  const skin = new THREE.MeshStandardMaterial({ color: 0x986b54, roughness: .94 });
  const sock = new THREE.MeshStandardMaterial({ color: 0xe5d9cb, roughness: 1 });
  const shape = (geometry, material, x, y, z) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  };
  shape(new THREE.CylinderGeometry(.3, .25, .55, 12), kit, 0, 1.32, 0).scale.z = .7;
  shape(new THREE.CylinderGeometry(.24, .26, .25, 12), dark, 0, .94, 0).scale.z = .7;
  shape(new THREE.SphereGeometry(.16, 14, 12), skin, 0, 1.83, 0).scale.set(.9, 1.15, .95);
  shape(new THREE.SphereGeometry(.163, 14, 10, 0, Math.PI * 2, 0, Math.PI * .56), dark, 0, 1.89, 0);
  for (const side of [-1, 1]) {
    shape(new THREE.CapsuleGeometry(.085, .25, 4, 8), skin, side * .23, .72, 0);
    shape(new THREE.CapsuleGeometry(.071, .27, 4, 8), sock, side * .23, .34, 0);
    shape(new THREE.BoxGeometry(.16, .10, .25), dark, side * .23, .07, -.05);
    const arm = shape(new THREE.CapsuleGeometry(.065, .38, 4, 8), skin, side * .36, 1.18, 0);
    arm.rotation.z = side * -.22;
  }
  const marker = new THREE.Mesh(new THREE.ConeGeometry(.10, .16, 3), new THREE.MeshBasicMaterial({ color: 0xff795f }));
  marker.position.y = 2.12;
  marker.rotation.x = Math.PI;
  group.add(marker);
  group.visible = false;
  scene.add(group);
  return {
    group,
    toggle(player) {
      group.visible = !group.visible;
      if (group.visible) {
        group.position.set(
          THREE.MathUtils.clamp(player.position.x + player.direction.x * 3.5, -32, 32),
          0,
          THREE.MathUtils.clamp(player.position.z + player.direction.z * 3.5, -50, 50),
        );
        group.rotation.y = Math.atan2(player.direction.x, player.direction.z);
      }
      return group.visible;
    },
    isAheadOf(player, ball) {
      if (!group.visible) return false;
      const dx = group.position.x - ball.position.x;
      const dz = group.position.z - ball.position.z;
      return Math.hypot(dx, dz) < 3.4 && dx * player.direction.x + dz * player.direction.z > .3;
    },
  };
}
