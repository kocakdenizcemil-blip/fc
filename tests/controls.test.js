import test from 'node:test';
import assert from 'node:assert/strict';
import { directionFromArrows } from '../src/game/controls.js';

function assertDirection(mode, keys, expectedX, expectedZ, yaw = 0) {
  const result = directionFromArrows(new Set(keys), mode, yaw);
  assert.ok(Math.abs(result.x - expectedX) < 1e-9, `${mode}: x ${result.x}, beklenen ${expectedX}`);
  assert.ok(Math.abs(result.z - expectedZ) < 1e-9, `${mode}: z ${result.z}, beklenen ${expectedZ}`);
}

test('yandan kamerada sağ ileri, sol geri, yukarı sol ve aşağı sağdır', () => {
  assertDirection('side', ['ArrowRight'], 0, -1);
  assertDirection('side', ['ArrowLeft'], 0, 1);
  assertDirection('side', ['ArrowUp'], -1, 0);
  assertDirection('side', ['ArrowDown'], 1, 0);
});

test('arkadan ve POV kamerada yukarı ileri, aşağı geri, sol sol ve sağ sağdır', () => {
  for (const mode of ['behind', 'pov']) {
    assertDirection(mode, ['ArrowUp'], 0, -1);
    assertDirection(mode, ['ArrowDown'], 0, 1);
    assertDirection(mode, ['ArrowLeft'], -1, 0);
    assertDirection(mode, ['ArrowRight'], 1, 0);
  }
});

test('POV yön tuşları bakış yönüyle birlikte döner', () => {
  assertDirection('pov', ['ArrowUp'], -1, 0, Math.PI / 2);
  assertDirection('pov', ['ArrowRight'], 0, -1, Math.PI / 2);
  assertDirection('pov', ['ArrowUp'], 1, 0, -Math.PI / 2);
  assertDirection('pov', ['ArrowLeft'], 0, -1, -Math.PI / 2);
});

test('çapraz hareket normalize edilir, zıt tuşlar birbirini iptal eder', () => {
  const diagonal = directionFromArrows(new Set(['ArrowUp', 'ArrowRight']), 'behind');
  assert.ok(Math.abs(diagonal.length() - 1) < 1e-9);
  assertDirection('behind', ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'], 0, 0);
});
