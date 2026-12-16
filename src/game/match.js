import * as THREE from 'three';
import { Player, KICK_CONTACT_DELAY, PASS_CONTACT_DELAY } from './player.js';
import { GoalkeeperAI } from './defending.js';
import { selectReceiver, receiverPoint, selectAIOutlet, canFirstTouch, PASS_RECEIVE_RADIUS, waitForThroughRun, throughRunTarget } from './passing.js';
import { assessTackle, pressTarget, keepOutsideCarrier } from './tackling.js';
import { shotPlacement } from './shots.js';

const V = (x, z) => new THREE.Vector3(x, 0, z);
const distance = (a, b) => Math.hypot(a.position.x - b.position.x, a.position.z - b.position.z);
const clampToField = z => THREE.MathUtils.clamp(z, -49, 49);

export class PracticeMatch {
  constructor(scene, primary, runner, support) {
    const make = (style, number, goalkeeper = false) => new Player(scene, { style, number, goalkeeper });
    this.ours = [primary, runner, support, make('own', 3), make('own', 5), make('own', 8)];
    this.theirs = Array.from({length: 6}, (_, i) => make('opponent', i + 2));
    this.homeKeeper = new GoalkeeperAI(make('home_keeper', 1, true), 1);
    this.awayKeeper = new GoalkeeperAI(make('away_keeper', 1, true), -1);
    this.all = [...this.ours, ...this.theirs, this.homeKeeper.player, this.awayKeeper.player];
    this.baseOwn = [[0,1.2],[8,-6],[-8,-6],[-15,20],[15,20],[-3,-4]];
    this.baseAway = [[3,-11],[-12,-8],[12,-8],[-15,-26],[15,-26],[0,-12]];
    this.active = false;
    this.score = [0, 0];
    this.clock = 0;
    this.stats = { aiPasses: 0, aiShots: 0, ownPasses: 0, ownShots: 0, aiFirstTouches: 0, ownAIFirstTouches: 0, tackles: 0, captures: 0 };
    this.pending = null;
    this.owner = null;
    this.ownerTime = 0;
    this.stealCooldown = 0;
    this.challenge = null;
    this.tackleCooldowns = new Map();
    this.defenderMemory = new Map();
    this.lastTackle = null;
    this.lastKicker = null;
    this.lastTouchTeam = 'own';
    this.lastKickAge = 0;
    this.lastKickWasAI = false;
    this.consecutiveAIFirstTouches = 0;
    this.lastReceiver = null;
    this.receiveTarget = null;
    this.receiveRunDirection = null;
    this.kickoffSide = 'own';
    this.setPiece = null;
    this.setVisible(false);
  }

  setVisible(visible) {
    this.active = visible;
    for (const actor of this.all) {
      actor.group.visible = visible;
      actor.markers.visible = false;
    }
  }

  teamOf(actor) { return this.ours.includes(actor) ? 'own' : this.theirs.includes(actor) ? 'opponent' : null; }
  attackEnd(actor) { return this.teamOf(actor) === 'opponent' ? 1 : -1; }
  teammates(actor) { return this.teamOf(actor) === 'opponent' ? this.theirs : this.ours; }
  opponents(actor) { return this.teamOf(actor) === 'opponent' ? this.ours : this.theirs; }

  start(game) {
    this.setVisible(true);
    this.score = [0, 0]; this.clock = 0;
    this.stats = { aiPasses: 0, aiShots: 0, ownPasses: 0, ownShots: 0, aiFirstTouches: 0, ownAIFirstTouches: 0, tackles: 0, captures: 0 };
    this.kickoffSide = 'own';
    this.kickoff(game);
  }

  kickoff(game) {
    this.pending = null; this.ownerTime = 0; this.stealCooldown = 1.2;
    this.challenge = null; this.tackleCooldowns = new Map(); this.defenderMemory = new Map(); this.lastTackle = null;
    this.lastKicker = null; this.lastTouchTeam = this.kickoffSide; this.lastKickAge = 0; this.lastKickWasAI = false; this.consecutiveAIFirstTouches = 0;
    this.lastReceiver = null; this.receiveTarget = null; this.receiveRunDirection = null;
    this.setPiece = null;
    [...this.ours, ...this.theirs].forEach((actor, i) => {
      actor.reset(); actor.group.visible = true; actor.markers.visible = false;
      const own = i < this.ours.length;
      const base = own ? this.baseOwn[i] : this.baseAway[i - this.ours.length];
      actor.position.set(base[0], 0, base[1]);
      actor.direction.set(0, 0, own ? -1 : 1);
      actor.group.rotation.y = own ? 0 : Math.PI;
    });
    this.homeKeeper.reset(); this.awayKeeper.reset();
    this.homeKeeper.player.group.visible = true; this.awayKeeper.player.group.visible = true;
    this.owner = this.kickoffSide === 'opponent' ? this.theirs[0] : this.ours[0];
    this.owner.position.set(0, 0, this.kickoffSide === 'own' ? 1.2 : -1.2);
    game.ball.reset();
    game.ball.matchMode = true;
    game.ball.position.set(.25, .11, this.kickoffSide === 'own' ? .18 : -.18);
    game.ball.velocity.set(0, 0, 0);
    game.ball.wasControlled = true;
    game.ball.syncMesh();
    game.player.setPov(false);
    game.player = this.ours[0];
    game.player.setPov(game.cameraMode === 'pov');
    game.player.markers.visible = game.cameraMode !== 'pov';
  }

  startSetPiece(outInfo, game) {
    const awardingTeam = this.lastTouchTeam === 'own' ? 'opponent' : 'own';
    const teamActors = awardingTeam === 'own' ? this.ours : this.theirs;
    const oppActors = awardingTeam === 'own' ? this.theirs : this.ours;
    const end = awardingTeam === 'own' ? -1 : 1;

    this.pending = null;
    this.challenge = null;
    this.ownerTime = 0;
    this.stealCooldown = .9;
    this.lastReceiver = null;
    this.receiveTarget = null;
    this.receiveRunDirection = null;
    game.passReceiver = null;
    game.passTarget = null;
    game.passGuideTime = 0;

    let type = 'throw_in';
    let ballPos = new THREE.Vector3(outInfo.x, .11, outInfo.z);
    let taker = null;
    let facing = new THREE.Vector3(0, 0, end);

    if (outInfo.kind === 'touchline') {
      type = 'throw_in';
      const side = outInfo.side;
      ballPos.set(side * 33.85, .11, outInfo.z);
      taker = teamActors.reduce((best, a) => !best || distance(a, { position: ballPos }) < distance(best, { position: ballPos }) ? a : best, null);
      facing.set(-side, 0, 0);
      taker.position.set(side * 34.45, 0, outInfo.z);
      const others = teamActors.filter(a => a !== taker);
      others.forEach((mate, idx) => {
        const dz = [6 * end, -6 * end, 13 * end, -12 * end, 18 * end][idx] || 0;
        const dx = [-6 * side, -7 * side, -14 * side, -15 * side, -22 * side][idx] || -8 * side;
        mate.position.set(THREE.MathUtils.clamp(side * 34 + dx, -31, 31), 0, clampToField(outInfo.z + dz));
      });
      oppActors.forEach((opp, idx) => {
        const dz = [4 * end, -4 * end, 11 * end, -10 * end, 16 * end, -16 * end][idx] || 0;
        const dx = [-10 * side, -11 * side, -18 * side, -18 * side, -24 * side, -24 * side][idx] || -12 * side;
        opp.position.set(THREE.MathUtils.clamp(side * 34 + dx, -31, 31), 0, clampToField(outInfo.z + dz));
      });
    } else {
      const defendingGoalEnd = outInfo.end;
      const isCorner = (defendingGoalEnd === -1 && awardingTeam === 'own') ||
                       (defendingGoalEnd === 1 && awardingTeam === 'opponent');

      if (isCorner) {
        type = 'corner';
        const side = outInfo.x >= 0 ? 1 : -1;
        ballPos.set(side * 33.55, .11, defendingGoalEnd * 51.9);
        taker = teamActors.reduce((best, a) => !best || distance(a, { position: ballPos }) < distance(best, { position: ballPos }) ? a : best, null);
        facing.set(-side, 0, -defendingGoalEnd * .14).normalize();
        taker.position.set(side * 34.15, 0, defendingGoalEnd * 51.4);

        const boxZ = defendingGoalEnd * 44.5;
        const others = teamActors.filter(a => a !== taker);
        const attackSpots = [
          [side * 2.2, boxZ], [-side * 3.5, boxZ - defendingGoalEnd * 1.5],
          [0, boxZ - defendingGoalEnd * 4.5], [side * 12, boxZ - defendingGoalEnd * 8],
          [-side * 10, boxZ - defendingGoalEnd * 12],
        ];
        others.forEach((mate, idx) => {
          const spot = attackSpots[idx] || [0, boxZ - defendingGoalEnd * 10];
          mate.position.set(spot[0], 0, spot[1]);
        });
        oppActors.forEach((opp, idx) => {
          const defSpots = [
            [side * 4.2, defendingGoalEnd * 48.5], [0, defendingGoalEnd * 47.0],
            [-side * 3.0, defendingGoalEnd * 46.0], [side * 8.0, defendingGoalEnd * 43.0],
            [-side * 7.5, defendingGoalEnd * 41.0], [0, defendingGoalEnd * 37.0],
          ];
          const spot = defSpots[idx] || [0, defendingGoalEnd * 42];
          opp.position.set(spot[0], 0, spot[1]);
        });
      } else {
        type = 'goal_kick';
        const side = outInfo.x >= 0 ? 1 : -1;
        ballPos.set(side * 5.5, .11, defendingGoalEnd * 47.0);
        taker = teamActors.reduce((best, a) => !best || distance(a, { position: ballPos }) < distance(best, { position: ballPos }) ? a : best, null);
        facing.set(0, 0, -defendingGoalEnd);
        taker.position.set(side * 5.5, 0, defendingGoalEnd * 48.1);

        const others = teamActors.filter(a => a !== taker);
        const buildSpots = [
          [-side * 14, defendingGoalEnd * 38], [side * 17, defendingGoalEnd * 34],
          [0, defendingGoalEnd * 28], [-side * 11, defendingGoalEnd * 18],
          [side * 11, defendingGoalEnd * 15],
        ];
        others.forEach((mate, idx) => {
          const spot = buildSpots[idx] || [0, defendingGoalEnd * 25];
          mate.position.set(spot[0], 0, spot[1]);
        });
        oppActors.forEach((opp, idx) => {
          const pressSpots = [
            [0, defendingGoalEnd * 33], [-side * 12, defendingGoalEnd * 31],
            [side * 13, defendingGoalEnd * 30], [-side * 6, defendingGoalEnd * 20],
            [side * 7, defendingGoalEnd * 19], [0, defendingGoalEnd * 10],
          ];
          const spot = pressSpots[idx] || [0, defendingGoalEnd * 25];
          opp.position.set(spot[0], 0, spot[1]);
        });
      }
    }

    for (const actor of [...this.ours, ...this.theirs]) {
      actor.velocity.set(0, 0, 0);
      actor.speed = 0;
      actor.kickTime = 0;
      actor.stopTime = 0;
      actor.shielding = false;
    }
    taker.direction.copy(facing);
    taker.group.rotation.y = Math.atan2(-facing.x, -facing.z);

    game.ball.reset();
    game.ball.matchMode = true;
    game.ball.position.copy(ballPos);
    game.ball.velocity.set(0, 0, 0);
    game.ball.wasControlled = true;
    game.ball.syncMesh();

    this.owner = taker;
    this.ownerTime = 0;
    this.setPiece = {
      type,
      team: awardingTeam,
      taker,
      anchor: ballPos.clone(),
      aiTimer: awardingTeam === 'opponent' ? 1.15 : 0,
    };

    if (awardingTeam === 'own') {
      game.selectActor(taker, false);
    }
    const labels = {
      throw_in: awardingTeam === 'own' ? 'TAÇ ATIŞI (BİZ)' : 'TAÇ ATIŞI (RAKİP)',
      corner: awardingTeam === 'own' ? 'KORNER (BİZ) · Z İLE İÇERİDE OYNA' : 'KORNER (RAKİP)',
      goal_kick: awardingTeam === 'own' ? 'KALE VURUŞU (BİZ)' : 'KALE VURUŞU (RAKİP)',
    };
    game.notify(labels[type]);
    game.sound?.whistle(false);
  }

  onKick(actor, action) {
    this.owner = null;
    this.challenge = null;
    this.setPiece = null;
    this.lastKicker = actor;
    const team = this.teamOf(actor);
    if (team) this.lastTouchTeam = team;
    this.lastKickAge = 0;
    this.lastKickWasAI = Boolean(action.ai);
    this.consecutiveAIFirstTouches = action.ai && action.firstTouch ? (this.consecutiveAIFirstTouches || 0) + 1 : 0;
    this.lastReceiver = action.targetActor || null;
    this.receiveTarget = action.target?.clone() || null;
    this.receiveRunDirection = action.type?.includes('through')
      ? (action.passDirection || action.direction)?.clone().setY(0).normalize() || null : null;
    this.ownerTime = 0;
    this.stealCooldown = .4;
  }

  transfer(actor, ball, game, announce = false) {
    const previousOwner = this.owner;
    const throughRun = ['through', 'lob_through'].includes(ball.flightType) &&
      actor === this.lastReceiver && this.lastKicker && this.teamOf(actor) === this.teamOf(this.lastKicker);
    this.owner = actor; this.ownerTime = 0; this.stealCooldown = 1;
    this.pending = null; this.challenge = null; this.setPiece = null;
    const team = this.teamOf(actor);
    if (team) this.lastTouchTeam = team;
    this.consecutiveAIFirstTouches = 0;
    if (previousOwner === game.player && this.teamOf(actor) === 'opponent') game.cancelLostPossession?.();
    ball.wasControlled = true;
    ball.kickCooldown = 0;
    ball.velocity.multiplyScalar(.12);
    const toBall = ball.position.clone().sub(actor.position).setY(0);
    if (toBall.length() > 1.15) {
      toBall.setLength(1.15);
      ball.position.x = actor.position.x + toBall.x;
      ball.position.z = actor.position.z + toBall.z;
      ball.syncMesh();
    }
    ball.receivingTime = .35;
    ball.flightType = null; ball.flightGravity = 9.81;
    ball.assistedGoal = 0; ball.assistCorner = false; ball.assistWaypoint = null;
    this.stats.captures++;
    this.receiveTarget = null; this.receiveRunDirection = null;
    if (this.teamOf(actor) === 'own') {
      if (actor !== game.player) game.selectActor(actor, false);
      if (!throughRun || actor.speed <= 1.5 || !game.beginThroughRun?.(actor)) actor.stopBall();
    }
    game.passReceiver = null; game.passTarget = null; game.passKind = null; game.passRunDirection = null; game.passGuideTime = 0;
    if (announce) game.notify(this.teamOf(actor) === 'own' ? 'TOP SENDE' : 'RAKİP TOPU KAPTI');
  }

  beginChallenge(actor, ball, game, manual = false, slide = false) {
    if (!this.owner || this.teamOf(this.owner) === this.teamOf(actor) || this.challenge || this.setPiece) return false;
    // FC 27: Increased manual stand-tackle range (1.58m) vs AI
    const maxDist = slide ? 2.8 : (manual ? 2.15 : 1.9);
    const maxBallDist = slide ? 2.6 : (manual ? 1.92 : 1.7);
    if (distance(actor, this.owner) > maxDist || ball.distanceFrom(actor) > maxBallDist) {
      if (manual) game.notify(slide ? 'KAYMAK İÇİN BİRAZ DAHA YAKLAŞ' : 'MÜDAHALE İÇİN TOPA YAKLAŞ');
      return false;
    }
    if ((this.tackleCooldowns?.get(actor) || 0) > 0) return false;
    this.tackleCooldowns ||= new Map();
    this.tackleCooldowns.set(actor, slide ? 1.45 : .95);
    const slideDir = ball.position.clone().sub(actor.position).setY(0);
    if (slideDir.lengthSq() < .01) slideDir.copy(actor.direction);
    slideDir.normalize();
    this.challenge = {
      actor, carrier: this.owner, delay: slide ? .14 : (manual ? .18 : .24),
      manual, slide, slideDir, slideRemaining: slide ? .52 : 0,
    };
    if (slide) {
      actor.beginSlideTackle?.();
      game.sound?.slideTackle();
      if (manual) game.notify('KAYARAK MÜDAHALE');
    } else {
      actor.beginTackle?.();
      if (manual) game.notify('MÜDAHALE');
    }
    return true;
  }

  tryTackle(actor, ball, game) { return this.beginChallenge(actor, ball, game, true, false); }
  trySlideTackle(actor, ball, game) { return this.beginChallenge(actor, ball, game, true, true); }

  updateChallenge(dt, ball, game) {
    for (const [actor, remaining] of this.tackleCooldowns || []) {
      if (remaining <= dt) this.tackleCooldowns.delete(actor);
      else this.tackleCooldowns.set(actor, remaining - dt);
    }
    const challenge = this.challenge;
    if (!challenge) return;
    if (challenge.slide && challenge.slideRemaining > 0) {
      challenge.slideRemaining -= dt;
      const slideSpeed = 8.4 * Math.max(.2, challenge.slideRemaining / .52);
      challenge.actor.position.addScaledVector(challenge.slideDir, slideSpeed * dt);
      challenge.actor.position.x = THREE.MathUtils.clamp(challenge.actor.position.x, -33.2, 33.2);
      challenge.actor.position.z = THREE.MathUtils.clamp(challenge.actor.position.z, -51.4, 51.4);
    }
    if (this.owner !== challenge.carrier || !ball.wasControlled) {
      if (!challenge.slide || challenge.slideRemaining <= 0) this.challenge = null;
      return;
    }
    challenge.delay -= dt;
    if (challenge.delay > 0) return;
    const reach = challenge.slide ? 1.78 : (challenge.manual ? 1.56 : 1.36);
    const result = assessTackle(challenge.actor, challenge.carrier, ball, reach);
    this.lastTackle = { team: this.teamOf(challenge.actor), success: result.possible,
      reason: result.reason, shield: Boolean(challenge.carrier.shielding),
      front: result.front, bodyFront: result.bodyFront,
      ballDistance: result.ballDistance, bodyDistance: result.bodyDistance };
    if (!result.possible) {
      // FC 27 Off-balance dribbling: agile carrier rides failed/glancing challenge
      if (result.ballDistance < 1.85 && challenge.carrier.speed > 1.8) {
        const pushSide = Math.sign(challenge.carrier.position.x - challenge.actor.position.x) || 1;
        challenge.carrier.triggerOffBalance?.(pushSide);
      }
      if (!challenge.slide || challenge.slideRemaining <= 0) {
        this.challenge = null;
        if (challenge.manual) game.notify(result.reason === 'body' ? 'TOP GÖVDEYLE KORUNUYOR · YANDAN DENE' : 'MÜDAHALE KAÇTI');
      }
      return;
    }
    this.challenge = null;
    this.stats.tackles++;
    this.transfer(challenge.actor, ball, game, true);
    challenge.actor.stopBall();
  }

  perceivedDefenderTarget(actor, carrier, ball, side, skillActive) {
    this.defenderMemory ||= new Map();
    let mem = this.defenderMemory.get(actor);
    if (!mem) {
      mem = {
        lagPos: ball.position.clone().setY(0),
        lagVel: (carrier.velocity || new THREE.Vector3()).clone().setY(0),
        stunned: 0,
        lastSkillSeen: null,
      };
      this.defenderMemory.set(actor, mem);
    }

    const d = distance(actor, carrier);
    if (skillActive && d < 3.6 && mem.lastSkillSeen !== skillActive) {
      mem.lastSkillSeen = skillActive;
      mem.stunned = .48;
      mem.lagPos.addScaledVector(mem.lagVel, .25);
    } else if (!skillActive) {
      mem.lastSkillSeen = null;
    }

    if (mem.stunned > 0) {
      mem.stunned = Math.max(0, mem.stunned - (1 / 120));
      return mem.lagPos.clone();
    }

    const reactionAlpha = 1 - Math.exp(-4.4 * (1 / 120));
    mem.lagPos.lerp(ball.position.clone().setY(0), reactionAlpha);
    const curVel = (carrier.velocity || new THREE.Vector3()).clone().setY(0);
    if (mem.lagVel.length() > 3.2 && curVel.length() > 2.5 && mem.lagVel.dot(curVel) < -4) {
      mem.stunned = .32;
      return mem.lagPos.clone().addScaledVector(mem.lagVel, .18);
    }
    mem.lagVel.lerp(curVel, reactionAlpha);

    const laggedCarrier = {
      position: mem.lagPos,
      direction: carrier.direction,
      velocity: mem.lagVel,
    };
    const laggedBall = { position: mem.lagPos };
    return pressTarget(actor, laggedCarrier, laggedBall, side);
  }

  queueAIKick(actor, action) {
    const delay = action.targetActor ? PASS_CONTACT_DELAY : KICK_CONTACT_DELAY;
    this.pending = { ...action, actor, delay, ai: true };
    actor.kick(action.type, action.foot || null, delay);
  }

  publishAIFlight(actor, action, game) {
    if (this.teamOf(actor) !== 'own' || !action.targetActor) return;
    game.passReceiver = action.targetActor;
    game.passTarget = action.target.clone();
    game.passKind = action.type;
    game.passGuideTime = 1.8;
    game.lastPassReceiver = game.actors.indexOf(action.targetActor);
  }

  tryAIFirstTouch(actor, ball, game) {
    if (!this.lastKickWasAI || actor !== this.lastReceiver || actor === game.player ||
        this.teamOf(actor) !== this.teamOf(this.lastKicker) || (this.consecutiveAIFirstTouches || 0) >= 2 ||
        !['pass', 'short_pass', 'driven_pass', 'through', 'lob_pass', 'lob_through'].includes(ball.flightType) ||
        !canFirstTouch(ball, actor)) return false;
    const end = this.attackEnd(actor);
    if (Math.hypot(ball.position.x, end * 52.5 - ball.position.z) < 16) return false;
    const targetActor = selectAIOutlet(actor, this.teammates(actor), this.opponents(actor), end, ball.position, this.lastKicker);
    if (!targetActor) return false;
    const target = receiverPoint(targetActor, 'pass', end);
    const direction = target.clone().sub(ball.position).setY(0).normalize();
    const action = { actor, type: 'pass', power: .45, direction, target, targetActor, ai: true, firstTouch: true };
    const incoming = game.firstTouchSample(actor);
    if (!ball.kick(actor, action)) return false;
    actor.kick('pass', null, 0, { ballPosition: ball.position });
    actor.setKickStyle('pass', ball.strikeFoot);
    if (this.teamOf(actor) === 'own') game.selectActor(actor, false);
    this.onKick(actor, action);
    this.publishAIFlight(actor, action, game);
    this.stats.aiPasses++;
    this.stats.aiFirstTouches = (this.stats.aiFirstTouches || 0) + 1;
    if (this.teamOf(actor) === 'own') {
      this.stats.ownPasses++;
      this.stats.ownAIFirstTouches = (this.stats.ownAIFirstTouches || 0) + 1;
      game.notify('TAKIM · TEK PAS');
    }
    game.recordFirstTouch(actor, targetActor, 'pass', 'ai', incoming);
    return true;
  }

  chooseAIDecision(actor, ball) {
    const end = this.attackEnd(actor);
    const goalDistance = Math.hypot(ball.position.x, end * 52.5 - ball.position.z);
    const closest = this.opponents(actor).reduce((best, other) => Math.min(best, distance(actor, other)), Infinity);
    if (goalDistance < 24 && this.ownerTime > .55) {
      const side = actor.position.x >= 0 ? -.8 : .8;
      const direction = new THREE.Vector3(side, 0, end).normalize();
      const power = .55 + Math.random() * .3;
      this.queueAIKick(actor, { type: 'shot', power, direction,
        shotOptions: shotPlacement(ball.position, direction, power, 'shot', end, Math.random, { speed: actor.speed, direction: actor.direction }) });
      return;
    }
    if ((closest < 6 && this.ownerTime > .38) || this.ownerTime > 1.25) {
      const receiver = selectAIOutlet(actor, this.teammates(actor), this.opponents(actor), end, ball.position);
      if (receiver) {
        const target = receiverPoint(receiver, 'pass', end);
        this.queueAIKick(actor, { type: 'pass', power: .5,
          direction: target.clone().sub(ball.position).setY(0).normalize(), target, targetActor: receiver });
        return;
      }
    }
    if ((closest < 3.5 && this.ownerTime > .7) || this.ownerTime > 2.8) {
      const mates = this.teammates(actor);
      const ahead = mates.filter(mate => mate !== actor && (mate.position.z - actor.position.z) * end > 1.5 && distance(actor, mate) < 30);
      if (!ahead.length && closest > 2.0 && this.ownerTime < 4.2) return;
      const pool = ahead.length ? [actor, ...ahead] : mates;
      const receiver = selectReceiver(actor, pool, new THREE.Vector3(0, 0, end), 'through', end);
      if (receiver) {
        const kind = ahead.length ? 'pass' : 'through';
        const target = receiverPoint(receiver, kind, end);
        if (!ahead.length) {
          const forwardTarget = (target.z - actor.position.z) * end;
          if (forwardTarget < 3) target.z = clampToField(actor.position.z + end * 3);
        }
        this.queueAIKick(actor, { type: kind, power: .55, direction: target.clone().sub(ball.position).setY(0).normalize(), target, targetActor: receiver });
      }
    }
  }

  update(dt, game) {
    if (!this.active) return;
    this.clock += dt; this.stealCooldown = Math.max(0, this.stealCooldown - dt); this.lastKickAge += dt;
    const ball = game.ball;
    this.homeKeeper.update(dt, ball); this.awayKeeper.update(dt, ball);

    if (this.setPiece) {
      ball.position.copy(this.setPiece.anchor);
      ball.velocity.set(0, 0, 0);
      ball.syncMesh();
      if (this.setPiece.team === 'opponent' && !this.pending) {
        this.setPiece.aiTimer -= dt;
        if (this.setPiece.aiTimer <= 0) {
          const taker = this.setPiece.taker;
          const end = this.attackEnd(taker);
          const mates = this.teammates(taker).filter(m => m !== taker);
          const receiver = mates.reduce((best, m) => !best || distance(taker, m) < distance(taker, best) ? m : best, null);
          if (receiver) {
            const kind = this.setPiece.type === 'corner' ? 'corner_cross' : 'lob_pass';
            const target = receiverPoint(receiver, kind, end);
            this.queueAIKick(taker, {
              type: kind, power: .58,
              direction: target.clone().sub(ball.position).setY(0).normalize(),
              target, targetActor: receiver,
            });
          }
        }
      }
      if (this.pending) {
        this.pending.delay -= dt;
        if (this.pending.delay <= 0) {
          const action = this.pending; this.pending = null;
          if (ball.kick(action.actor, action)) {
            action.actor.setKickStyle(action.type, ball.strikeFoot);
            this.onKick(action.actor, action);
            game.sound?.kick(action.power, action.type);
          }
        }
      }
      // FC 27 Corner Kick Free Movement & Avoidance: if user switched to a receiver in the box, allow movement
      const allowBoxMovement = this.setPiece.type === 'corner' && this.setPiece.team === 'own' && game.player !== this.setPiece.taker;
      for (const actor of [...this.ours, ...this.theirs]) {
        if (actor === game.player && allowBoxMovement) continue;
        if (actor !== game.player) actor.update(dt, 0, 0, false, false, null, false, true);
      }
      return;
    }

    if (ball.scored || ball.outOfPlay || game.resetIn > 0) {
      for (const actor of [...this.ours, ...this.theirs]) if (actor !== game.player) actor.update(dt, 0, 0, false, false);
      return;
    }
    if (this.owner && !ball.wasControlled) this.owner = null;
    if (this.owner && ball.distanceFrom(this.owner) > 1.9) {
      this.owner = null; ball.wasControlled = false; ball.kickCooldown = 0;
    }
    if (!this.owner && ball.kickCooldown <= 0 && ball.position.y < .72) {
      let candidate = null, best = PASS_RECEIVE_RADIUS;
      for (const actor of [...this.ours, ...this.theirs]) {
        if (actor === this.lastKicker && this.lastKickAge < 1) continue;
        const firstTouch = (game.bufferedPass?.receiver === actor || this.lastKickWasAI) && canFirstTouch(ball, actor);
        if (actor === this.lastReceiver && !firstTouch && waitForThroughRun(ball, actor)) continue;
        const d = ball.distanceFrom(actor);
        if (d < best) { candidate = actor; best = d; }
      }
      if (candidate) {
        const userTouch = game.tryBufferedFirstTouch?.(candidate) || null;
        if (userTouch !== 'played' && (userTouch || !this.tryAIFirstTouch(candidate, ball, game))) {
          this.transfer(candidate, ball, game);
        }
      }
    }
    if (this.owner) this.ownerTime += dt;
    this.updateChallenge(dt, ball, game);

    // FC 27 Defending AI Rebalance: AI defenders do NOT auto-tackle the user's carrier.
    // Instead, they hold position/jockey and apply physical shoulder contact (off-balance),
    // requiring manual switching & timed stand/slide tackle to strip the ball.
    if (this.owner && this.stealCooldown <= 0 && !this.challenge) {
      const pressing = this.opponents(this.owner).filter(p => p !== game.player)
        .reduce((best, actor) => !best || distance(actor, this.owner) < distance(best, this.owner) ? actor : best, null);
      const mem = pressing ? this.defenderMemory?.get(pressing) : null;
      const isUserCarrier = this.owner === game.player;
      if (pressing && (!mem || mem.stunned <= 0)) {
        if (isUserCarrier) {
          // Physical shoulder jostle triggers FC 27 off-balance dribbling instead of cheap AI auto-steal
          if (distance(pressing, this.owner) < 1.05 && this.owner.speed > 2.2) {
            const side = Math.sign(this.owner.position.x - pressing.position.x) || 1;
            this.owner.triggerOffBalance?.(side);
          }
        } else if (assessTackle(pressing, this.owner, ball).possible) {
          this.beginChallenge(pressing, ball, game, false, false);
        }
      }
    }

    if (this.pending) {
      this.pending.delay -= dt;
      if (this.pending.delay <= 0) {
        const action = this.pending; this.pending = null;
        if (action.targetActor && action.target) {
          action.target = receiverPoint(action.targetActor, action.type, this.attackEnd(action.actor));
        }
        if (ball.kick(action.actor, action)) {
          action.actor.setKickStyle(action.type, ball.strikeFoot);
          this.onKick(action.actor, action);
          this.publishAIFlight(action.actor, action, game);
          game.sound?.kick(action.power, action.type);
          if (action.type === 'shot') {
            this.stats.aiShots++; if (this.teamOf(action.actor) === 'own') this.stats.ownShots++;
          } else {
            this.stats.aiPasses++; if (this.teamOf(action.actor) === 'own') this.stats.ownPasses++;
          }
        }
      }
    } else if (this.owner && this.owner !== game.player) {
      this.chooseAIDecision(this.owner, ball);
    }

    const attackingTeam = this.owner ? this.teamOf(this.owner)
      : this.lastKicker && ball.flightType ? this.teamOf(this.lastKicker) : null;
    const pressOwn = this.owner && this.teamOf(this.owner) === 'opponent'
      ? this.ours.filter(a => a !== game.player).reduce((best, a) => !best || distance(a, this.owner) < distance(best, this.owner) ? a : best, null) : null;
    const pressAway = this.owner && this.teamOf(this.owner) === 'own'
      ? this.theirs.reduce((best, a) => !best || distance(a, this.owner) < distance(best, this.owner) ? a : best, null) : null;

    const teammateContain = this.owner && this.teamOf(this.owner) === 'opponent' && game.keys?.has('KeyE') ? pressOwn : null;

    const looseOwn = !this.owner && (!ball.flightType || !this.lastReceiver)
      ? this.ours.reduce((best, a) => !best || ball.distanceFrom(a) < ball.distanceFrom(best) ? a : best, null) : null;
    const looseAway = !this.owner
      ? this.theirs.reduce((best, a) => !best || ball.distanceFrom(a) < ball.distanceFrom(best) ? a : best, null) : null;

    const carrierSkill = this.owner === game.player ? game.activeSkill?.type : null;

    for (const [team, base, end] of [[this.ours, this.baseOwn, -1], [this.theirs, this.baseAway, 1]]) {
      for (let i = 0; i < team.length; i++) {
        const actor = team[i];
        if (actor === game.player) continue;
        const isCarrier = actor === this.owner;
        const isPress = actor === pressOwn || actor === pressAway || actor === teammateContain;
        const isLooseChaser = actor === looseOwn || actor === looseAway;
        const isTriggeredRunner = game.triggeredRunner?.actor === actor && game.triggeredRunner.remaining > 0;
        let target;
        if (isCarrier) {
          const nearest = this.opponents(actor).reduce((best, other) => !best || distance(actor, other) < distance(actor, best) ? other : best, null);
          const avoid = nearest && distance(actor, nearest) < 4 ? Math.sign(actor.position.x - nearest.position.x || 1) * 3 : 0;
          target = V(THREE.MathUtils.clamp(actor.position.x * .7 + avoid, -24, 24), end * 48);
        } else if (isPress) {
          target = this.perceivedDefenderTarget(actor, this.owner, ball, i % 2 ? -1 : 1, carrierSkill);
          // FC 27 Teammate Contain holds slightly further back (1.45m) so manual switching is rewarded
          if (actor === teammateContain) {
            const away = actor.position.clone().sub(this.owner.position).setY(0);
            if (away.length() < 1.45 && away.lengthSq() > .001) {
              target = this.owner.position.clone().addScaledVector(away.normalize(), 1.45);
            }
          }
        } else if (isLooseChaser) {
          target = ball.position.clone().addScaledVector(ball.velocity, .22).setY(0);
        } else if (isTriggeredRunner) {
          // FC 27 Curved Run / Pass & Follow: bend around the defender into open channel
          const curveSide = (i % 2 === 0 ? 1 : -1) * 4.5 * Math.sin(Math.min(1, (2.2 - game.triggeredRunner.remaining) / 1.4) * Math.PI);
          target = V(THREE.MathUtils.clamp(actor.position.x + game.triggeredRunner.direction.x * 7 + curveSide, -30, 30),
            THREE.MathUtils.clamp(actor.position.z + end * 14, -47, 47));
        } else if (actor === this.lastReceiver && !this.owner && ball.flightType) {
          target = this.receiveTarget?.clone().setY(0)
            || ball.position.clone().addScaledVector(ball.velocity, .28).setY(0);
          if (this.receiveRunDirection && ball.flightType.includes('through')) {
            target = throughRunTarget(target, this.receiveRunDirection, ball.velocity);
          }
        } else {
          const attacking = attackingTeam === this.teamOf(actor);
          const formationZ = base[i][1] + ball.position.z * .70;
          const supportRun = [4, 10, 8, -11, -11, 7][i];
          // FC 27 Spatial Awareness: wingers make contextual curved inward/outward runs into space
          const wingCurve = attacking && (i === 1 || i === 2)
            ? Math.sin(this.clock * 1.4 + i) * 3.2 : 0;
          const targetZ = attacking ? THREE.MathUtils.lerp(formationZ, ball.position.z + end * supportRun, .8)
            : formationZ - end * 1.5;
          target = V(THREE.MathUtils.clamp(base[i][0] + ball.position.x * .18 + wingCurve, -30, 30),
            THREE.MathUtils.clamp(targetZ, -46, 46));
        }
        const motion = target.sub(actor.position).setY(0);
        const d = motion.length();
        if (d > (isPress || isLooseChaser ? .14 : .5)) motion.normalize(); else motion.set(0, 0, 0);
        const locked = this.pending?.actor === actor || actor.kickTime > 0 || this.challenge?.actor === actor;
        let facing = this.challenge?.actor === actor ? ball.position.clone().sub(actor.position).setY(0).normalize()
          : game.bufferedFacing?.(actor) || null;
        if (!facing && !this.owner && this.lastKickWasAI && actor === this.lastReceiver && ball.flightType) {
          const outlet = selectAIOutlet(actor, this.teammates(actor), this.opponents(actor), end, actor.position, this.lastKicker);
          if (outlet) facing = outlet.position.clone().sub(actor.position).setY(0).normalize();
        }
        const throughRunner = actor === this.lastReceiver && !this.owner && ball.flightType?.includes('through');
        const jockey = isPress && (this.owner?.shielding || this.owner === game.player) && distance(actor, this.owner) < 2.8;
        actor.update(dt, motion.x, motion.z, isCarrier || (isPress && !jockey) || isLooseChaser || isTriggeredRunner || throughRunner || d > 5,
          false, facing, isCarrier || jockey, locked);
        if (isPress && this.owner) keepOutsideCarrier(actor, this.owner);
        actor.markers.visible = false;
      }
    }
  }

  afterBall(game) {
    let saved = false;
    if (this.homeKeeper.trySave(game.ball)) {
      saved = true;
      this.lastTouchTeam = 'own';
      game.sound?.keeperSave(this.homeKeeper.holdingBall);
    }
    if (this.awayKeeper.trySave(game.ball)) {
      saved = true;
      this.lastTouchTeam = 'opponent';
      game.sound?.keeperSave(this.awayKeeper.holdingBall);
    }
    if (saved) { this.owner = null; game.notify('KALECİ KURTARDI'); }
    return saved;
  }

  onGoal(end) {
    if (end === -1) { this.score[0]++; this.kickoffSide = 'opponent'; }
    else { this.score[1]++; this.kickoffSide = 'own'; }
  }
}