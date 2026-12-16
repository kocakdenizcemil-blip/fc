import * as THREE from 'three';

/** Arrow keys are transformed into field-space based on the current camera. */
export function directionFromArrows(keys, cameraMode, povYaw = 0) {
  const horizontal = Number(keys.has('ArrowRight')) - Number(keys.has('ArrowLeft'));
  const vertical = Number(keys.has('ArrowDown')) - Number(keys.has('ArrowUp'));
  const direction = new THREE.Vector3();
  if (cameraMode === 'side') {
    // Screen-right goes towards the near goal (-Z); screen-up is field-left.
    direction.set(vertical, 0, -horizontal);
  } else if (cameraMode === 'pov') {
    // Forward and strafe use the stable goal-facing axis, not transient head pitch.
    direction.set(
      Math.cos(povYaw) * horizontal + Math.sin(povYaw) * vertical,
      0,
      -Math.sin(povYaw) * horizontal + Math.cos(povYaw) * vertical,
    );
  } else {
    // Behind camera: -Z points up the screen, +X points right.
    direction.set(horizontal, 0, vertical);
  }
  if (direction.lengthSq() > 1) direction.normalize();
  return direction;
}
