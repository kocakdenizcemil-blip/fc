import test from 'node:test';
import assert from 'node:assert/strict';
import { SkillInput, skillBallOffset } from '../src/game/skills.js';

function harness() {
  const input = new SkillInput();
  const keys = new Set();
  let time = 1;
  return {
    input, keys,
    press(code) { keys.add(code); const result = input.press(code, keys, time); time += .02; return result; },
    release(code) { keys.delete(code); },
    tick(dt) { time += dt; return input.update(dt, keys, time); },
  };
}

function combination(stick, arrows) {
  const h = harness();
  h.press(stick); h.release(stick);
  for (const arrow of arrows) h.press(arrow);
  return h.tick(.17)?.type;
}

test('sayı tuşlarıyla tek ve çapraz yön kombinasyonları ayrılır', () => {
  const cases = [
    ['Numpad8', ['ArrowRight'], 'double_touch'],
    ['Numpad2', ['ArrowRight'], 'double_touch'],
    ['Numpad8', ['ArrowRight', 'ArrowUp'], 'step_over'],
    ['Numpad2', ['ArrowRight', 'ArrowDown'], 'step_over'],
    ['Numpad8', ['ArrowRight', 'ArrowDown'], 'matthews'],
    ['Numpad2', ['ArrowRight', 'ArrowUp'], 'matthews'],
    ['Numpad8', ['ArrowDown'], 'heel_chop'],
    ['Numpad2', ['ArrowUp'], 'heel_chop'],
    ['Numpad4', ['ArrowUp'], 'cruyff'],
    ['Numpad4', ['ArrowDown'], 'cruyff'],
    ['Numpad6', ['ArrowUp'], 'crossover'],
    ['Numpad6', ['ArrowDown'], 'crossover'],
    ['Numpad4', ['ArrowRight', 'ArrowUp'], 'scotch'],
    ['Numpad4', ['ArrowRight', 'ArrowDown'], 'scotch'],
  ];
  for (const [stick, arrows, expected] of cases) assert.equal(combination(stick, arrows), expected, `${stick} ${arrows}`);
});

test('elastico ve ters elastico eşzamanlı analog tuşlarını tanır', () => {
  for (const [first, arrow, expected] of [
    ['Numpad2', 'ArrowUp', 'elastico'], ['Numpad8', 'ArrowDown', 'reverse_elastico'],
  ]) {
    const h = harness();
    h.press(first); h.press('Numpad6'); h.release(first); h.release('Numpad6');
    h.press('ArrowRight'); h.press(arrow);
    assert.equal(h.tick(.17)?.type, expected);
  }
});

test('roulette yön sırası, analog basışı ve basılı ball roll çalışır', () => {
  const roulette = harness();
  for (const code of ['Numpad8', 'Numpad6', 'Numpad2', 'Numpad4']) { roulette.press(code); roulette.release(code); }
  roulette.press('ArrowRight');
  assert.equal(roulette.tick(.17)?.type, 'roulette');

  const rainbow = harness();
  assert.equal(rainbow.press('Numpad5'), null);
  rainbow.release('Numpad5');
  assert.equal(rainbow.press('Numpad5')?.type, 'rainbow');

  const roll = harness();
  roll.press('Numpad8');
  assert.equal(roll.tick(.33)?.type, 'ball_roll');
  assert.equal(roll.tick(.4), null);
  roll.input.allowAnotherRoll();
  assert.equal(roll.tick(.33)?.type, 'ball_roll');
});

test('çift Shift çapraz koşuyu, C ve sağ bacak arası girişini tanır', () => {
  const run = harness();
  run.press('ShiftLeft'); run.release('ShiftLeft');
  run.press('ArrowRight'); run.press('ArrowUp');
  assert.equal(run.press('ShiftLeft')?.type, 'run_around');
  const nutmeg = harness();
  nutmeg.press('KeyC');
  assert.equal(nutmeg.press('ArrowRight')?.type, 'nutmeg');
});

test('çalım yörüngeleri topa farklı ve sonlu ayak hareketleri uygular', () => {
  const names = ['fake_shot', 'double_touch', 'step_over', 'matthews', 'heel_chop', 'cruyff', 'crossover', 'scotch', 'ball_roll', 'roulette', 'elastico', 'reverse_elastico', 'rainbow'];
  const samples = names.map((name) => skillBallOffset(name, .25, 1));
  for (const sample of samples) assert.ok(Number.isFinite(sample.forward) && Number.isFinite(sample.lateral));
  assert.ok(new Set(samples.map((v) => `${v.forward.toFixed(3)}:${v.lateral.toFixed(3)}`)).size >= 10);
  assert.notEqual(skillBallOffset('elastico', .25, 1).lateral, skillBallOffset('reverse_elastico', .25, 1).lateral);
});

test('I/J/K/L sağ analog ve U basışı, NumPad ile aynı hareketleri üretir', () => {
  for (const [letter, numpad, arrows] of [
    ['KeyI', 'Numpad8', ['ArrowRight', 'ArrowUp']],
    ['KeyK', 'Numpad2', ['ArrowRight', 'ArrowDown']],
    ['KeyJ', 'Numpad4', ['ArrowUp']],
    ['KeyL', 'Numpad6', ['ArrowDown']],
  ]) assert.equal(combination(letter, arrows), combination(numpad, arrows), letter);
  const h = harness();
  h.press('KeyU'); h.release('KeyU');
  assert.equal(h.press('KeyU')?.type, 'rainbow');
});

test('çaprazın ikinci oku kısa gecikmeyle basılsa da doğru hareket seçilir', () => {
  const h = harness();
  h.press('Numpad8'); h.release('Numpad8');
  h.press('ArrowRight');
  assert.equal(h.tick(.10), null);
  h.press('ArrowUp');
  assert.equal(h.tick(.06)?.type, 'step_over');
});
