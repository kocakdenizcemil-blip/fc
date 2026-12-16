// I/J/K/L are the requested right-stick keys; NumPad remains available too.
const STICK = {
  Numpad8: 'up', KeyI: 'up', Numpad2: 'down', KeyK: 'down',
  Numpad4: 'back', KeyJ: 'back', Numpad6: 'forward', KeyL: 'forward',
};
const STICK_CLICK = new Set(['Numpad5', 'KeyU']);
const ARROWS = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];
const hasStick = (keys, value) => Object.entries(STICK).some(([code, direction]) => direction === value && keys.has(code));
const heldArrows = (keys) => new Set(ARROWS.filter((key) => keys.has(key)));
const diagonal = (arrows) => (arrows.has('ArrowUp') || arrows.has('ArrowDown')) &&
  (arrows.has('ArrowLeft') || arrows.has('ArrowRight'));

export const SKILL_LABELS = {
  fake_shot: 'ŞUT İPTALİ', fake_cross: 'ORTA İPTALİ', run_around: 'RUN AROUND',
  nutmeg: 'BACAK ARASI', double_touch: 'DOUBLE TOUCH', step_over: 'STEP OVER',
  matthews: 'MATTHEWS', heel_chop: 'HEEL CHOP', cruyff: 'CRUYFF TURN',
  crossover: 'CROSS OVER', scotch: 'SCOTCH MOVE', ball_roll: 'BALL ROLL',
  roulette: 'ROULETTE', elastico: 'ELASTICO', reverse_elastico: 'TERS ELASTICO',
  rainbow: 'RAINBOW FLICK',
};

export const SKILL_DURATIONS = {
  fake_shot: .62, fake_cross: .62, run_around: .9, nutmeg: .75,
  double_touch: .72, step_over: .75, matthews: .72, heel_chop: .72,
  cruyff: .85, crossover: .8, scotch: .8, ball_roll: .65,
  roulette: 1.02, elastico: .7, reverse_elastico: .7, rainbow: .9,
};

/** Recognises discrete keyboard gestures without binding them to game physics. */
export class SkillInput {
  constructor() { this.reset(); }
  reset() {
    this.history = [];
    this.chord = null;
    this.pending = null;
    this.lastClick = -Infinity;
    this.lastSprint = -Infinity;
    this.runUntil = -Infinity;
    this.rollTime = 0;
    this.rollFired = false;
  }
  clearGesture() {
    this.history = [];
    this.chord = null;
    this.pending = null;
    this.rollTime = 0;
    this.rollFired = true;
  }
  schedule(now, keys) {
    // Briefly collect both arrow keys so a human can form a diagonal chord.
    if (!this.pending) this.pending = { due: now + .14, arrows: new Set() };
    for (const key of heldArrows(keys)) this.pending.arrows.add(key);
  }
  press(code, keys, now) {
    if (STICK_CLICK.has(code)) {
      if (now - this.lastClick <= .4) {
        this.lastClick = -Infinity;
        this.clearGesture();
        return { type: 'rainbow', side: 1 };
      }
      this.lastClick = now;
      return null;
    }
    if (code === 'ShiftLeft' || code === 'ShiftRight') {
      if (now - this.lastSprint <= .4) this.runUntil = now + .55;
      this.lastSprint = now;
      if (this.runUntil >= now && diagonal(heldArrows(keys))) {
        this.runUntil = -Infinity;
        return { type: 'run_around', side: keys.has('ArrowUp') || keys.has('ArrowLeft') ? -1 : 1 };
      }
    }
    if (STICK[code]) {
      const direction = STICK[code];
      this.history.push({ direction, time: now });
      this.history = this.history.filter((item) => now - item.time <= 1.1).slice(-6);
      if (hasStick(keys, 'forward') && hasStick(keys, 'up')) this.chord = { value: 'up_forward', time: now };
      else if (hasStick(keys, 'forward') && hasStick(keys, 'down')) this.chord = { value: 'down_forward', time: now };
      this.rollTime = 0;
      this.rollFired = false;
      if (heldArrows(keys).size) this.schedule(now, keys);
    }
    if (ARROWS.includes(code)) {
      if (code === 'ArrowRight' && keys.has('KeyC')) return { type: 'nutmeg', side: 1 };
      if (this.runUntil >= now && diagonal(heldArrows(keys))) {
        this.runUntil = -Infinity;
        return { type: 'run_around', side: keys.has('ArrowUp') || keys.has('ArrowLeft') ? -1 : 1 };
      }
      if (this.history.some((item) => now - item.time <= .8)) this.schedule(now, keys);
      if (this.pending) this.pending.arrows.add(code);
    }
    return null;
  }
  update(dt, keys, now) {
    if (this.pending && now >= this.pending.due) {
      const arrows = new Set([...this.pending.arrows, ...heldArrows(keys)]);
      const type = this.classify(arrows, now);
      const last = this.history.at(-1)?.direction;
      this.pending = null;
      if (type) {
        const side = last === 'down' || arrows.has('ArrowDown') ? -1 : 1;
        this.clearGesture();
        return { type, side };
      }
    }
    const up = hasStick(keys, 'up');
    const down = hasStick(keys, 'down');
    if ((up || down) && !heldArrows(keys).size && !hasStick(keys, 'forward') && !hasStick(keys, 'back')) {
      this.rollTime += dt;
      if (this.rollTime >= .32 && !this.rollFired) {
        this.rollFired = true;
        this.history = [];
        return { type: 'ball_roll', side: up ? 1 : -1 };
      }
    } else {
      this.rollTime = 0;
      this.rollFired = false;
    }
    return null;
  }
  allowAnotherRoll() { this.rollTime = 0; this.rollFired = false; }
  classify(arrows, now) {
    const recent = this.history.filter((item) => now - item.time <= 1.1);
    const names = recent.map((item) => item.direction);
    const last = recent.at(-1);
    const right = arrows.has('ArrowRight');
    const up = arrows.has('ArrowUp');
    const down = arrows.has('ArrowDown');
    if (!last || now - last.time > .8) return null;
    if (right && names.slice(-4).join(',') === 'up,forward,down,back') return 'roulette';
    if (this.chord && now - this.chord.time <= .8 && right) {
      if (this.chord.value === 'down_forward' && up) return 'elastico';
      if (this.chord.value === 'up_forward' && down) return 'reverse_elastico';
    }
    if (last.direction === 'up' || last.direction === 'down') {
      if (right && ((last.direction === 'up' && up) || (last.direction === 'down' && down))) return 'step_over';
      if (right && ((last.direction === 'up' && down) || (last.direction === 'down' && up))) return 'matthews';
      if (right && !up && !down) return 'double_touch';
      if ((last.direction === 'up' && down) || (last.direction === 'down' && up)) return 'heel_chop';
    }
    if (last.direction === 'back' && right && (up || down)) return 'scotch';
    if (last.direction === 'back' && (up || down)) return 'cruyff';
    if (last.direction === 'forward' && (up || down)) return 'crossover';
    return null;
  }
}

/** Simple, replaceable trajectories relative to the player's feet. */
export function skillBallOffset(type, progress, side = 1) {
  const t = Math.max(0, Math.min(1, progress));
  const pulse = Math.sin(Math.PI * t);
  const wave = Math.sin(2 * Math.PI * t);
  let forward = .96;
  let lateral = .25;
  switch (type) {
    case 'fake_shot': case 'fake_cross': lateral += side * .38 * pulse; forward -= .22 * pulse; break;
    case 'double_touch': lateral += side * .68 * wave; forward += .12 * pulse; break;
    case 'step_over': lateral += side * .12 * pulse; forward += .10 * pulse; break;
    case 'matthews': lateral += side * (.66 * wave + .14 * pulse); break;
    case 'heel_chop': forward -= 1.1 * pulse; lateral += side * .45 * pulse; break;
    case 'cruyff': forward -= 1.25 * pulse; lateral += side * .7 * pulse; break;
    case 'crossover': lateral += side * .7 * pulse; forward -= .5 * pulse; break;
    case 'scotch': lateral += side * (.55 * wave + .25 * pulse); forward -= .4 * pulse; break;
    case 'ball_roll': lateral += side * .9 * t; forward -= .15 * pulse; break;
    case 'roulette': forward -= .65 * pulse; lateral += side * .42 * wave; break;
    case 'elastico': lateral += side * .9 * wave; forward += .22 * pulse; break;
    case 'reverse_elastico': lateral -= side * .9 * wave; forward += .22 * pulse; break;
    case 'rainbow': forward -= .35 * pulse; lateral += .15 * pulse; break;
    default: break;
  }
  return { forward, lateral };
}
