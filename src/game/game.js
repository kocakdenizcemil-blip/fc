import * as THREE from 'three';
import { createStadium } from './stadium.js';
import { Player, KICK_CONTACT_DELAY, PASS_CONTACT_DELAY } from './player.js';
import { Ball } from './ball.js';
import { directionFromArrows } from './controls.js';
import { SkillInput, SKILL_LABELS, SKILL_DURATIONS, skillBallOffset } from './skills.js';
import { createTrainingDummy } from './training.js';
import { createTrainingWall } from './defending.js';
import { PracticeMatch } from './match.js';
import { selectReceiver, receiverPoint, selectFirstTouchReceiver, canFirstTouch, waitForThroughRun, throughRunTarget, PASS_RECEIVE_RADIUS, FIRST_TOUCH_MAX_HEIGHT } from './passing.js';
import { SHOT_TYPES, SHOT_LABELS, shotAim, shotPlacement, chargedShotType, contactShotType, aerialStrikePlan } from './shots.js';
import { automaticPovView, approachAngle, broadcastView, freeKickView } from './cameras.js';

const CONTROL_KEYS = new Set([
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
  'KeyW', 'KeyS', 'KeyD', 'KeyA', 'KeyC',
  'ShiftLeft', 'ShiftRight', 'KeyQ', 'KeyE', 'KeyR', 'KeyH', 'KeyF', 'KeyT',
  'Numpad8', 'Numpad2', 'Numpad4', 'Numpad6', 'Numpad5',
  'KeyI', 'KeyJ', 'KeyK', 'KeyL', 'KeyU', 'KeyZ', 'KeyG', 'Escape', 'Enter',
]);
const CAMERA_MODES = ['side', 'pov', 'behind'];
const CAMERA_LABELS = { side: 'YANDAN', pov: 'POV', behind: 'ARKADAN' };
const POV_BASE_PITCH = -.64;
const CHARGE_SECONDS = .9;
const FREE_KICK_BACK_SECONDS = .92;
const FREE_KICK_APPROACH_SECONDS = .72;
const FREE_KICK_CONTACT_FORWARD = .94;
const FREE_KICK_CONTACT_SIDE = .33;
const PASS_TYPES = new Set(['pass', 'driven_pass', 'short_pass', 'through', 'lob_pass', 'lob_through']);
const pad = (value) => String(value).padStart(2, '0');

export class Game {
  constructor(container) {
    this.container = container;
    this.keys = new Set();
    this.touchVector = { x: 0, y: 0, active: false };
    this.skillInput = new SkillInput();
    this.gameTime = 0;
    this.activeSkill = null;
    this.lastSkill = null;
    this.lastReception = null;
    this.practiceMode = 'free';
    this.cornerSide = 1;
    this.practicePhase = 'ready';
    this.blitzEnabled = true;
    this.zConsumed = false;
    this.crossTarget = null;
    this.autoHeader = null;
    this.autoHeaderAttempted = false;
    this.skillGuideOpen = false;
    this.started = false;
    this.menuOpen = true;
    this.menuPage = 'home';
    this.guideOpen = false;
    this.placingBall = false;
    this.freeKickPosition = new THREE.Vector3(4.25, .11, -35.42);
    this.freeKickAimOffset = 0;
    this.freeKickCurlInput = 0;
    this.freeKickHeightInput = 0;
    this.setPieceAnchor = null;
    this.freeKickSequence = null;
    this.receiveRun = null;
    this.triggeredRunner = null;
    this.lastReceiveRun = null;
    this.chargeReceiver = null;
    this.passReceiver = null;
    this.passTarget = null;
    this.passKind = null;
    this.passRunDirection = null;
    this.passGuideTime = 0;
    this.lastPassReceiver = null;
    this.lastShotOptions = null;
    this.bufferedPass = null;
    this.firstTouchCount = 0;
    this.lastFirstTouch = null;
    this.charging = false;
    this.preChargeApproach = false;
    this.queuedReleaseOnReach = false;
    this.charge = 0;
    this.chargeKind = 'shot';
    this.chargeKey = null;
    this.chargeOptions = null;
    this.aimSelected = false;
    this.ballAnchor = null;
    this.shotType = 'shot';
    this.shotDirection = new THREE.Vector3(0, 0, -1);
    this.lastKickDirection = new THREE.Vector3(0, 0, -1);
    this.pendingAction = null;
    this.lastAction = null;
    this.lastAutoFired = false;
    this.shotPeak = 0;
    this.cameraMode = 'side';
    this.cameraTrack = 'player';
    this.activeCamera = null;
    this.freeKickViewTime = 0;
    this.freeKickTravelled = 0;
    this.wasMovingInput = false;
    this.povYaw = 0;
    this.povPitch = POV_BASE_PITCH;
    this.povControlYaw = 0;
    this.povWatchRemaining = 0;
    this.shots = 0;
    this.goals = 0;
    this.resetIn = 0;
    this.pendingMatchSetPiece = null;
    this.accumulator = 0;
    this.lastFrame = 0;
    this.toastTimer = null;
    this.lastDribbleTouch = 0;
    this.ui = {
      menu: document.getElementById('pause-menu'),
      menuHome: document.getElementById('menu-home'),
      start: document.getElementById('start-button'),
      placementHint: document.getElementById('placement-hint'),
      matchControls: document.getElementById('match-controls'),
      shieldIndicator: document.getElementById('shield-indicator'),
      scoreLabelLeft: document.getElementById('score-label-left'),
      scoreLabelRight: document.getElementById('score-label-right'),
      matchClock: document.getElementById('match-clock'),
      goals: document.getElementById('goals'),
      shots: document.getElementById('shots'),
      charge: document.getElementById('charge-panel'),
      chargeTitle: document.getElementById('charge-title'),
      chargeFill: document.getElementById('charge-fill'),
      chargePercent: document.getElementById('charge-percent'),
      chargeHint: document.getElementById('charge-hint'),
      cameraButton: document.getElementById('camera-button'),
      cameraLabel: document.getElementById('camera-label'),
      guide: document.getElementById('guide-panel'),
      guideButton: document.getElementById('guide-toggle'),
      guideLabel: document.getElementById('guide-toggle-label'),
      skillsPanel: document.getElementById('skills-panel'),
      skillsButton: document.getElementById('skills-toggle'),
      movementHint: document.getElementById('movement-hint'),
      toast: document.getElementById('toast'),
      loading: document.getElementById('loading'),
      practicePanel: document.getElementById('practice-panel'),
      practiceName: document.getElementById('practice-name'),
      practiceHint: document.getElementById('practice-hint'),
      blitzButton: document.getElementById('blitz-button'),
      blitzLabel: document.getElementById('blitz-label'),
    };
    this.createScene();
    this.bindInput();
    this.bindTouchControls();
    this.resize();
    this.resetRound();
    this.setCamera('side', true);
    this.setMenuPage('home');
    this.renderer.render(this.scene, this.camera);
    this.ui.loading.classList.add('done');
    this.renderer.setAnimationLoop((timestamp) => this.animate(timestamp));
  }

  createScene() {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x111e24);
    this.scene.fog = new THREE.Fog(0x182a28, 105, 205);
    this.camera = new THREE.PerspectiveCamera(47, 1, .04, 300);
    this.cameraLook = new THREE.Vector3();
    this.scene.add(this.camera);
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.04;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.domElement.tabIndex = -1;
    this.renderer.domElement.setAttribute('aria-label', '3B futbol sahası: oklar hareket ve hedef, D şut, S pas, W ara pas, A orta, Q aşırtma değiştirici, Esc menü.');
    this.container.appendChild(this.renderer.domElement);

    const ambient = new THREE.HemisphereLight(0xe4f5ef, 0x374b30, 1.45);
    this.scene.add(ambient);
    const mainLight = new THREE.DirectionalLight(0xf3fff2, 2.05);
    mainLight.position.set(-24, 45, 20);
    mainLight.target.position.set(0, 0, -20);
    mainLight.castShadow = true;
    mainLight.shadow.mapSize.set(1024, 1024);
    mainLight.shadow.camera.left = -56;
    mainLight.shadow.camera.right = 56;
    mainLight.shadow.camera.top = 76;
    mainLight.shadow.camera.bottom = -76;
    mainLight.shadow.camera.near = 1;
    mainLight.shadow.camera.far = 180;
    mainLight.shadow.bias = -.00015;
    mainLight.shadow.normalBias = .03;
    this.scene.add(mainLight, mainLight.target);
    const rim = new THREE.DirectionalLight(0x98d7ca, .55);
    rim.position.set(20, 15, -45);
    this.scene.add(rim);
    this.stadium = createStadium(this.scene, this.renderer);
    this.primaryPlayer = new Player(this.scene, { number: 10 });
    this.runner = new Player(this.scene, { number: 9 });
    this.support = new Player(this.scene, { number: 7 });
    this.player = this.primaryPlayer;
    this.match = new PracticeMatch(this.scene, this.primaryPlayer, this.runner, this.support);
    this.actors = this.match.ours;
    this.ball = new Ball(this.scene);
    this.trainingDummy = createTrainingDummy(this.scene);
    this.wall = createTrainingWall(this.scene, index => new Player(this.scene, { style: 'opponent', number: index + 2 }));
    this.wall.hide();
    this.passGuide = new THREE.Group();
    const guideMat = new THREE.MeshBasicMaterial({ color: 0xd7ff5c, transparent: true, opacity: .9, depthTest: false, depthWrite: false });
    this.passLine = new THREE.Mesh(new THREE.CylinderGeometry(.028, .028, 1, 8), guideMat);
    this.passLine.renderOrder = 30;
    this.passGuide.add(this.passLine);
    const haloMat = new THREE.MeshBasicMaterial({ color: 0xbfff34, transparent: true, opacity: .18, depthTest: false, depthWrite: false });
    this.passLineHalo = new THREE.Mesh(new THREE.CylinderGeometry(.095, .095, 1, 8), haloMat);
    this.passLineHalo.renderOrder = 29;
    this.passGuide.add(this.passLineHalo);
    this.passRing = new THREE.Mesh(new THREE.RingGeometry(.48, .57, 32), new THREE.MeshBasicMaterial({
      color: 0xd7ff5c, transparent: true, opacity: .95, side: THREE.DoubleSide, depthTest: false, depthWrite: false,
    }));
    this.passRing.rotation.x = -Math.PI / 2;
    this.passRing.renderOrder = 31;
    this.passGuide.add(this.passRing);
    this.passGuide.visible = false;
    this.scene.add(this.passGuide);

    this.freeKickGuide = new THREE.Group();
    const fkMat = new THREE.MeshBasicMaterial({ color: 0xe6ff70, transparent: true, opacity: .78, depthTest: false, depthWrite: false });
    this.fkLine = new THREE.Mesh(new THREE.CylinderGeometry(.024, .024, 1, 8), fkMat);
    this.fkLine.renderOrder = 30;
    this.freeKickGuide.add(this.fkLine);
    this.fkTargetRing = new THREE.Mesh(new THREE.RingGeometry(.28, .42, 28), new THREE.MeshBasicMaterial({
      color: 0xe6ff70, transparent: true, opacity: .9, side: THREE.DoubleSide, depthTest: false, depthWrite: false,
    }));
    this.fkTargetRing.renderOrder = 31;
    this.freeKickGuide.add(this.fkTargetRing);
    this.freeKickGuide.visible = false;
    this.scene.add(this.freeKickGuide);
  }

  bindInput() {
    window.addEventListener('resize', () => this.resize());
    window.addEventListener('keydown', (event) => this.keyDown(event));
    window.addEventListener('keyup', (event) => this.keyUp(event));
    window.addEventListener('blur', () => this.clearInput());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.clearInput();
      this.lastFrame = 0;
    });
    this.renderer.domElement.addEventListener('click', () => { if (!this.menuOpen) this.focusGame(); });
    this.ui.start.addEventListener('click', () => this.start());
    document.getElementById('reset-button').addEventListener('click', () => {
      this.resetRound(); this.notify('KONUM SIFIRLANDI'); this.start();
    });
    this.ui.cameraButton.addEventListener('click', () => this.cycleCamera(1));
    for (const mode of CAMERA_MODES) document.getElementById(`camera-${mode}`).addEventListener('click', () => this.setCamera(mode));
    this.ui.guideButton.addEventListener('click', () => this.setMenuPage('guide'));
    this.ui.skillsButton.addEventListener('click', () => this.setMenuPage('skills'));
    document.getElementById('menu-training').addEventListener('click', () => this.setMenuPage('practice'));
    for (const button of document.querySelectorAll('[data-menu-back]')) button.addEventListener('click', () => this.setMenuPage('home'));
    document.getElementById('skills-close').addEventListener('click', () => this.setMenuPage('home'));
    for (const [id, mode] of [
      ['practice-free', 'free'], ['practice-corner', 'corner'], ['practice-free-kick', 'free_kick'],
      ['practice-penalty', 'penalty'], ['practice-match', 'match'],
    ]) {
      document.getElementById(id).addEventListener('click', () => { this.setPractice(mode); this.start(); });
    }
    document.getElementById('place-ball').addEventListener('click', () => {
      if (this.practiceMode !== 'free_kick') this.setPractice('free_kick');
      else this.resetRound();
      this.placingBall = true;
      this.ui.placementHint.classList.remove('is-hidden');
      this.start();
      this.notify('OKLARLA TOPU TAŞI · ENTER İLE ONAYLA');
    });
    this.ui.blitzButton.addEventListener('click', () => this.toggleBlitz());
    document.getElementById('dummy-toggle').addEventListener('click', () => this.toggleDummy());
    const full = document.getElementById('fullscreen-button');
    full.addEventListener('click', async () => {
      try {
        if (document.fullscreenElement) await document.exitFullscreen();
        else await document.documentElement.requestFullscreen();
      } catch { this.notify('TAM EKRAN KULLANILAMIYOR'); }
    });
    document.addEventListener('fullscreenchange', () => {
      const label = document.fullscreenElement ? 'Tam ekrandan çık' : 'Tam ekranı aç';
      full.title = label; full.setAttribute('aria-label', label);
    });
  }

  bindTouchControls() {
    const fakeEvent = (code) => ({
      code,
      repeat: false,
      target: document.body,
      preventDefault() {},
    });

    const menuBtn = document.getElementById('mobile-menu-btn');
    if (menuBtn) {
      menuBtn.addEventListener('click', () => {
        if (this.menuOpen) this.start();
        else this.setMenu(true);
      });
    }
    const escClose = document.getElementById('menu-esc-close');
    if (escClose) {
      escClose.addEventListener('click', () => {
        if (this.started) this.start();
      });
    }
    const confirmPlacement = document.getElementById('placement-confirm-btn');
    if (confirmPlacement) {
      confirmPlacement.addEventListener('click', () => {
        if (this.placingBall) this.keyDown(fakeEvent('Enter'));
      });
    }

    const stick = document.getElementById('touch-stick');
    const knob = document.getElementById('touch-stick-knob');
    if (stick && knob) {
      let stickTouchId = null;
      const maxRadius = 44;
      const updateStick = (clientX, clientY) => {
        const rect = stick.getBoundingClientRect();
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        let dx = clientX - cx;
        let dy = clientY - cy;
        const dist = Math.hypot(dx, dy);
        if (dist > maxRadius) {
          dx = (dx / dist) * maxRadius;
          dy = (dy / dist) * maxRadius;
        }
        knob.style.transform = `translate(${dx}px, ${dy}px)`;
        const normX = dx / maxRadius;
        const normY = dy / maxRadius;
        if (Math.hypot(normX, normY) < .14) {
          this.touchVector.x = 0;
          this.touchVector.y = 0;
          this.touchVector.active = false;
        } else {
          this.touchVector.x = normX;
          this.touchVector.y = normY;
          this.touchVector.active = true;
          if (this.charging) this.updateChargeAim();
          this.updateBufferedAim();
          if (this.pendingAction && this.practiceMode !== 'free_kick') {
            this.updatePendingAim(this.pendingAction, this.directionInput());
          }
        }
      };
      const resetStick = () => {
        stickTouchId = null;
        knob.style.transform = 'translate(0px, 0px)';
        this.touchVector.x = 0;
        this.touchVector.y = 0;
        this.touchVector.active = false;
      };

      stick.addEventListener('touchstart', (e) => {
        e.preventDefault();
        if (stickTouchId !== null) return;
        const t = e.changedTouches[0];
        stickTouchId = t.identifier;
        updateStick(t.clientX, t.clientY);
      }, { passive: false });

      stick.addEventListener('touchmove', (e) => {
        e.preventDefault();
        for (const t of e.changedTouches) {
          if (t.identifier === stickTouchId) {
            updateStick(t.clientX, t.clientY);
            break;
          }
        }
      }, { passive: false });

      const endStickTouch = (e) => {
        for (const t of e.changedTouches) {
          if (t.identifier === stickTouchId) {
            resetStick();
            break;
          }
        }
      };
      stick.addEventListener('touchend', endStickTouch);
      stick.addEventListener('touchcancel', endStickTouch);

      let mouseDown = false;
      stick.addEventListener('mousedown', (e) => {
        if (e.button !== 0) return;
        mouseDown = true;
        updateStick(e.clientX, e.clientY);
      });
      window.addEventListener('mousemove', (e) => {
        if (mouseDown) updateStick(e.clientX, e.clientY);
      });
      window.addEventListener('mouseup', () => {
        if (mouseDown) { mouseDown = false; resetStick(); }
      });
    }

    for (const btn of document.querySelectorAll('.touch-btn[data-code]')) {
      const code = btn.dataset.code;
      let held = false;
      const press = (e) => {
        e.preventDefault();
        if (held) return;
        held = true;
        btn.classList.add('is-pressed');
        this.keyDown(fakeEvent(code));
      };
      const release = (e) => {
        if (e) e.preventDefault();
        if (!held) return;
        held = false;
        btn.classList.remove('is-pressed');
        this.keyUp(fakeEvent(code));
      };
      btn.addEventListener('touchstart', press, { passive: false });
      btn.addEventListener('touchend', release, { passive: false });
      btn.addEventListener('touchcancel', release, { passive: false });
      btn.addEventListener('mousedown', press);
      btn.addEventListener('mouseup', release);
      btn.addEventListener('mouseleave', release);
    }
  }

  focusGame() { this.renderer.domElement.focus({ preventScroll: true }); }

  effectiveCameraMode() {
    return this.practiceMode === 'free_kick' && (this.practicePhase === 'ready' || this.freeKickViewTime > 0)
      ? 'free_kick' : this.cameraMode;
  }

  freeKickControlYaw() {
    const anchor = this.setPieceAnchor || this.ball.position;
    const towardGoal = new THREE.Vector3(this.freeKickAimOffset - anchor.x, 0, -52.5 - anchor.z).normalize();
    if (towardGoal.lengthSq() < .01) towardGoal.set(0, 0, -1);
    return Math.atan2(-towardGoal.x, -towardGoal.z);
  }

  directionFromTouch(cameraMode, povYaw = 0) {
    const horizontal = this.touchVector.x;
    const vertical = this.touchVector.y;
    const direction = new THREE.Vector3();
    if (cameraMode === 'side') {
      direction.set(vertical, 0, -horizontal);
    } else if (cameraMode === 'pov') {
      direction.set(
        Math.cos(povYaw) * horizontal + Math.sin(povYaw) * vertical,
        0,
        -Math.sin(povYaw) * horizontal + Math.cos(povYaw) * vertical,
      );
    } else {
      direction.set(horizontal, 0, vertical);
    }
    if (direction.lengthSq() > 1) direction.normalize();
    return direction;
  }

  directionInput() {
    if (this.touchVector.active) {
      if (this.effectiveCameraMode() === 'free_kick')
        return this.directionFromTouch('pov', this.freeKickControlYaw());
      return this.directionFromTouch(this.cameraMode, this.povControlYaw);
    }
    if (this.effectiveCameraMode() === 'free_kick')
      return directionFromArrows(this.keys, 'pov', this.freeKickControlYaw());
    return directionFromArrows(this.keys, this.cameraMode, this.povControlYaw);
  }

  intendedDirection() {
    const direction = this.directionInput();
    if (direction.lengthSq() > .001) return direction.normalize();
    if (this.effectiveCameraMode() === 'pov') return new THREE.Vector3(-Math.sin(this.povControlYaw), 0, -Math.cos(this.povControlYaw));
    return this.player.direction.clone().normalize();
  }

  goalEnd() { return this.practiceMode === 'match' ? -1 : null; }

  chooseReceiver(kind, direction = this.shotDirection) {
    const teammates = this.practiceMode === 'match' ? this.match.ours : this.actors;
    return selectReceiver(this.player, teammates, direction, kind, -1);
  }

  updateChargeAim() {
    const direction = this.directionInput();
    let changed = false;
    if (direction.lengthSq() > .001) {
      direction.normalize();
      changed = direction.distanceToSquared(this.shotDirection) > .0001;
      this.shotDirection.copy(direction); this.aimSelected = true;
    }
    const corner = (this.practiceMode === 'corner' && this.practicePhase === 'ready' && this.shotType !== 'chip') ||
      (this.practiceMode === 'match' && this.match.setPiece?.type === 'corner' && this.shotType !== 'chip');
    if (this.chargeKind === 'shot' && !corner) return;
    const kind = corner ? 'corner_cross' : this.chargeKind;
    const stillEligible = this.chargeReceiver && selectReceiver(this.player,
      [this.player, this.chargeReceiver], this.shotDirection, kind, -1) === this.chargeReceiver;
    if (changed || !stillEligible) {
      this.chargeReceiver = this.chooseReceiver(kind, this.shotDirection);
      this.updatePassGuide();
    }
  }

  updateBufferedAim() {
    const buffered = this.bufferedPass;
    if (!buffered || buffered.released) return;
    const direction = this.directionInput();
    if (direction.lengthSq() > .001) buffered.direction.copy(direction.normalize());
  }

  bufferPass(code) {
    if (this.practiceMode === 'match' && this.match.owner && this.match.teamOf(this.match.owner) === 'opponent') return false;
    const pendingReceiver = PASS_TYPES.has(this.pendingAction?.type) ? this.pendingAction.targetActor : null;
    const flyingReceiver = PASS_TYPES.has(this.ball.flightType) && !this.ball.wasControlled ? this.passReceiver : null;
    const receiver = pendingReceiver || flyingReceiver;
    if (!receiver) return false;
    const through = code === 'KeyW';
    const lob = this.keys.has('KeyQ');
    const driven = !lob && !through && this.keys.has('KeyC');
    if (pendingReceiver && lob && this.pendingAction.pendingQOriginal) {
      this.pendingAction.type = this.pendingAction.pendingQOriginal;
      this.pendingAction.pendingQOriginal = null;
      this.pendingAction.target = receiverPoint(pendingReceiver, this.pendingAction.type, -1, this.pendingAction.passDirection);
      this.player.setKickStyle(this.pendingAction.type);
    }
    const direction = this.directionInput();
    if (direction.lengthSq() < .001 && pendingReceiver) direction.copy(this.pendingAction.passDirection || this.pendingAction.direction);
    if (direction.lengthSq() < .001 && flyingReceiver) direction.copy(this.ball.velocity).setY(0);
    if (direction.lengthSq() < .001) direction.copy(receiver.direction).setY(0);
    if (direction.lengthSq() < .001) direction.set(0, 0, -1);
    this.bufferedPass = {
      key: code, kind: lob ? (through ? 'lob_through' : 'lob_pass') : driven ? 'driven_pass' : (through ? 'through' : 'pass'),
      receiver, launched: Boolean(flyingReceiver), released: false, direction: direction.normalize(),
      pressedAt: this.gameTime, releasedAt: null, expires: this.gameTime + 5,
    };
    this.updatePassGuide();
    this.notify('TEK PAS HAZIR · TOP AYAĞA GELİNCE');
    return true;
  }

  bufferedOutlet(buffered = this.bufferedPass, atBall = false) {
    if (!buffered) return null;
    const actor = buffered.receiver;
    const teammates = this.practiceMode === 'match' ? this.match.ours : this.actors;
    const end = this.practiceMode === 'match' ? this.match.attackEnd(actor) : -1;
    return selectFirstTouchReceiver(actor, teammates, buffered.direction, buffered.kind, end,
      atBall ? this.ball.position : actor.position);
  }

  bufferedFacing(actor) {
    if (this.bufferedPass?.receiver !== actor) return null;
    const target = this.bufferedOutlet();
    if (!target) return null;
    return target.position.clone().sub(actor.position).setY(0).normalize();
  }

  updateBufferedPass() {
    const buffered = this.bufferedPass;
    if (!buffered) return;
    const incoming = PASS_TYPES.has(this.ball.flightType) && !this.ball.wasControlled && this.passReceiver === buffered.receiver;
    if (incoming) buffered.launched = true;
    if (this.ball.scored || this.ball.outOfPlay || this.gameTime > buffered.expires ||
        (this.practiceMode === 'match' && this.match.owner && this.match.teamOf(this.match.owner) === 'opponent')) {
      this.bufferedPass = null; return;
    }
    if (!buffered.launched) {
      if (!this.pendingAction || this.pendingAction.targetActor !== buffered.receiver) this.bufferedPass = null;
    } else if (!incoming) {
      this.bufferedPass = null;
    }
  }

  firstTouchSample(actor) {
    return { position: this.ball.position.clone(), velocity: this.ball.velocity.clone(),
      actorPosition: actor.position.clone(), controlled: this.ball.wasControlled };
  }

  recordFirstTouch(actor, target, kind, source, incoming) {
    const team = this.practiceMode === 'match' ? this.match.teamOf(actor) : 'own';
    const teammates = this.practiceMode === 'match' && team === 'opponent' ? this.match.theirs : this.actors;
    this.firstTouchCount++;
    this.lastFirstTouch = {
      time: this.gameTime, team, source, kind, actor: teammates.indexOf(actor), target: teammates.indexOf(target),
      contact: incoming.position.toArray(), actorPosition: incoming.actorPosition.toArray(),
      incoming: incoming.velocity.toArray(), outgoing: this.ball.velocity.toArray(),
      afterContact: this.ball.position.toArray(), incomingControlled: incoming.controlled,
      kickTime: actor.kickTime, stopTime: actor.stopTime,
    };
  }

  tryBufferedFirstTouch(actor) {
    const buffered = this.bufferedPass;
    if (!buffered || buffered.receiver !== actor || this.passReceiver !== actor ||
        !PASS_TYPES.has(this.ball.flightType) || !canFirstTouch(this.ball, actor)) return null;
    const targetActor = this.bufferedOutlet(buffered, true);
    this.bufferedPass = null;
    if (!targetActor) {
      this.notify('TEK PAS İÇİN BU YÖNDE TAKIM ARKADAŞI YOK');
      return 'no_target';
    }
    const end = this.practiceMode === 'match' ? this.match.attackEnd(actor) : -1;
    const target = receiverPoint(targetActor, buffered.kind, end, buffered.direction);
    const heldUntil = buffered.releasedAt ?? this.gameTime;
    const power = Math.max(.12, Math.min(1, (heldUntil - buffered.pressedAt) / CHARGE_SECONDS));
    const incoming = this.firstTouchSample(actor);
    this.selectActor(actor, false);
    actor.kick(buffered.kind, null, 0, { ballPosition: this.ball.position });
    const action = { actor, type: buffered.kind, power, direction: buffered.direction.clone(),
      passDirection: buffered.direction.clone(), target, targetActor, firstTouch: true };
    if (!this.finishKick(action)) {
      actor.kickTime = 0;
      return 'missed';
    }
    this.recordFirstTouch(actor, targetActor, buffered.kind, 'user', incoming);
    this.notify(`TEK PAS · ${SHOT_LABELS[buffered.kind] || 'PAS'}`);
    return 'played';
  }

  updatePassGuide() {
    const bufferedTarget = this.bufferedOutlet();
    const actor = bufferedTarget || (this.charging ? this.chargeReceiver
      : this.pendingAction?.targetActor || (this.passGuideTime > 0 ? this.passReceiver : null));
    if (!actor || !actor.group.visible) { this.passGuide.visible = false; return; }
    const start = (bufferedTarget ? this.bufferedPass.receiver.position : this.ball.position).clone().setY(.065);
    const kind = bufferedTarget ? this.bufferedPass.kind : this.charging ? this.chargeKind
      : this.pendingAction?.type || this.passKind;
    const direction = bufferedTarget ? this.bufferedPass.direction : this.charging ? this.shotDirection
      : this.pendingAction?.passDirection || this.lastKickDirection;
    let end = actor.position.clone();
    if (kind?.includes('through')) {
      end = !bufferedTarget && !this.charging && !this.pendingAction && this.passTarget
        ? this.passTarget.clone() : receiverPoint(actor, kind, -1, direction);
    }
    end.setY(.065);
    const delta = end.clone().sub(start);
    const length = delta.length();
    if (length < .1) { this.passGuide.visible = false; return; }
    const mid = start.clone().add(end).multiplyScalar(.5);
    const rotation = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), delta.normalize());
    for (const line of [this.passLine, this.passLineHalo]) {
      line.position.copy(mid); line.quaternion.copy(rotation); line.scale.set(1, length, 1);
    }
    this.passRing.position.copy(end).setY(.075);
    this.passGuide.visible = true;
  }

  updateFreeKickGuide() {
    const show = this.practiceMode === 'free_kick' && this.practicePhase === 'ready' &&
      !this.placingBall && this.player === this.primaryPlayer;
    if (!show) {
      this.freeKickGuide.visible = false;
      return;
    }
    const anchor = this.setPieceAnchor || this.ball.position;
    const upPressed = this.keys.has('ArrowUp') || (this.touchVector.active && this.touchVector.y < -.4);
    const downPressed = this.keys.has('ArrowDown') || (this.touchVector.active && this.touchVector.y > .4);
    const targetY = upPressed ? .55 : downPressed ? 2.25 : 1.45;
    const target = new THREE.Vector3(this.freeKickAimOffset, targetY, -52.5);
    const start = anchor.clone().setY(.14);
    const delta = target.clone().sub(start);
    const length = delta.length();
    if (length < .5) { this.freeKickGuide.visible = false; return; }
    const mid = start.clone().add(target).multiplyScalar(.5);
    const rotation = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), delta.clone().normalize());
    this.fkLine.position.copy(mid);
    this.fkLine.quaternion.copy(rotation);
    this.fkLine.scale.set(1, length, 1);
    this.fkTargetRing.position.copy(target);
    this.freeKickGuide.visible = true;
  }

  triggerForwardRun() {
    if (!this.ball.wasControlled) return;
    const forward = this.intendedDirection();
    const candidate = this.chooseReceiver('through', forward);
    if (!candidate) return;
    this.triggeredRunner = { actor: candidate, direction: forward.clone(), remaining: 2.2 };
    this.notify('KOŞU TETİKLENDİ');
  }

  keyDown(event) {
    if (!CONTROL_KEYS.has(event.code)) return;
    const targetTag = event.target?.tagName;
    if (targetTag === 'INPUT' || targetTag === 'TEXTAREA' || targetTag === 'SELECT') return;
    if (event.code === 'Escape') {
      event.preventDefault();
      if (!event.repeat) { if (this.menuOpen) this.start(); else this.setMenu(true); }
      return;
    }
    if (this.menuOpen || !this.started) return;
    event.preventDefault();
    this.keys.add(event.code);
    if (this.placingBall) {
      if (event.code === 'Enter' && !event.repeat) {
        this.freeKickPosition.copy(this.ball.position);
        this.placingBall = false;
        this.keys.clear();
        this.beginFreeKickPreparation();
        this.ui.placementHint.classList.add('is-hidden');
        this.notify('TOP YERLEŞTİRİLDİ · OKLARLA NİŞAN AL');
      }
      return;
    }
    if (event.code.startsWith('Arrow')) {
      if (this.charging) this.updateChargeAim();
      this.updateBufferedAim();
    }
    if (event.repeat) return;

    if ((event.code === 'KeyE' && this.keys.has('KeyC')) || (event.code === 'KeyC' && this.keys.has('KeyE'))) {
      if (this.charging || this.pendingAction || this.receiveRun || this.bufferedPass) {
        this.charging = false;
        this.preChargeApproach = false;
        this.queuedReleaseOnReach = false;
        this.pendingAction = null;
        this.chargeKey = null;
        this.ballAnchor = null;
        this.chargeReceiver = null;
        this.receiveRun = null;
        this.bufferedPass = null;
        this.passGuide.visible = false;
        this.ui.charge.classList.add('is-hidden');
        this.player.clearChargePose();
        this.player.kickTime = 0;
        this.notify('İPTAL EDİLDİ (SUPER CANCEL)');
        return;
      }
    }

    if (event.code === 'KeyT') { this.toggleDummy(); return; }
    if (event.code === 'KeyQ' && this.bufferedPass) {
      if (this.bufferedPass.kind === 'pass') this.bufferedPass.kind = 'lob_pass';
      else if (this.bufferedPass.kind === 'through') this.bufferedPass.kind = 'lob_through';
      this.updatePassGuide();
      return;
    }
    if (event.code === 'KeyQ' && this.charging) {
      if (this.chargeKind === 'shot') {
        this.shotType = 'chip';
        if ((this.practiceMode === 'corner' && this.practicePhase === 'ready') ||
            (this.practiceMode === 'match' && this.match.setPiece?.type === 'corner')) {
          this.chargeReceiver = null; this.ui.charge.classList.remove('is-hidden'); this.updatePassGuide();
        }
      }
      else if (['pass', 'short_pass', 'driven_pass'].includes(this.chargeKind)) this.chargeKind = 'lob_pass';
      else if (this.chargeKind === 'through') this.chargeKind = 'lob_through';
      this.updateChargeUI();
      return;
    }
    if (event.code === 'KeyQ' && !this.charging && !this.pendingAction && this.ball.wasControlled && !this.match.setPiece) {
      this.triggerForwardRun();
      return;
    }
    if (event.code === 'KeyZ') { this.zConsumed = false; return; }
    if (event.code === 'KeyG') {
      if (this.practiceMode === 'match') { this.notify('G: SERBEST ANTRENMANDA KULLAN'); return; }
      if (this.pendingAction || this.charging || this.activeSkill || this.player.kickTime > 0) return;
      if (this.practiceMode !== 'free') this.setPractice('free');
      this.resetIn = 0;
      const lower = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
      this.ball.launchPracticeFeed(this.player, lower);
      this.notify(lower ? 'BEL HİZASI ORTA GELİYOR' : 'YÜKSEK ORTA GELİYOR');
      return;
    }

    const cancelCharge = this.charging && ['shot', 'cross', 'practice_cross'].includes(this.chargeKind);
    const cancelPending = this.pendingAction &&
      (SHOT_TYPES.has(this.pendingAction.type) || ['cross', 'corner_cross', 'practice_cross'].includes(this.pendingAction.type));
    if (event.code === 'KeyS' && (cancelCharge || cancelPending)) {
      const cross = ['cross', 'corner_cross', 'practice_cross'].includes(this.pendingAction?.type || this.chargeKind);
      this.charging = false;
      this.preChargeApproach = false;
      this.queuedReleaseOnReach = false;
      this.pendingAction = null;
      this.chargeKey = null;
      this.ballAnchor = null;
      this.crossTarget = null;
      this.chargeReceiver = null;
      this.passGuide.visible = false;
      this.ui.charge.classList.add('is-hidden');
      this.player.clearChargePose();
      this.player.kickTime = 0;
      if (this.practiceMode === 'free_kick' && this.practicePhase === 'ready') {
        this.beginFreeKickPreparation();
        this.notify('FRİKİK İPTAL · YENİDEN HAZIRLAN');
      } else this.startSkill({ type: cross ? 'fake_cross' : 'fake_shot', side: this.keys.has('ArrowUp') ? -1 : 1 });
      return;
    }

    if (['KeyS', 'KeyW'].includes(event.code) && this.bufferPass(event.code)) return;
    if (this.pendingAction) {
      const action = this.pendingAction;
      if (event.code === 'KeyQ') {
        if (action.selection) {
          action.selection.base = 'chip'; action.type = this.practiceMode === 'penalty' && this.practicePhase === 'ready' ? 'panenka' : 'chip';
          action.special = false; action.foot = null; this.player.setKickStyle(action.type); this.updatePendingUI(action);
        } else if (['pass', 'driven_pass', 'short_pass', 'through'].includes(action.type)) {
          action.pendingQOriginal = action.type;
          action.type = action.type === 'through' ? 'lob_through' : 'lob_pass';
          if (action.targetActor) action.target = receiverPoint(action.targetActor, action.type, -1, action.passDirection);
          this.player.setKickStyle(action.type);
        }
        return;
      }
      if (event.code.startsWith('Arrow')) this.updatePendingAim(action, this.directionInput());
      if (action.aerial && ['KeyC', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight'].includes(event.code)) {
        const standing = { position: this.player.position, direction: this.player.direction, velocity: new THREE.Vector3() };
        const updated = aerialStrikePlan(this.ball, standing, this.keys,
          ['corner_cross', 'practice_cross', 'cross'].includes(this.ball.flightType));
        if (updated && ['bicycle', 'diving_header'].includes(updated.type)) {
          action.type = updated.type;
          action.direction.copy(updated.direction);
          this.player.setKickStyle(updated.type);
          this.updatePendingAim(action, this.directionInput());
          this.updatePendingUI(action);
        }
      }
      if (['KeyW', 'KeyD', 'KeyC', 'ArrowRight'].includes(event.code) && !action.aerial) {
        const last = action.taps[event.code] ?? -Infinity;
        const isDoubleTap = this.gameTime - last <= .28;
        action.taps[event.code] = this.gameTime;
        const special = contactShotType(action, event.code, this.keys, isDoubleTap);
        if (special && action.type !== special) {
          action.type = special;
          action.special = true;
          action.foot = null;
          this.player.setKickStyle(special);
          this.updatePendingUI(action);
          this.notify(`${SHOT_LABELS[special]} · TEMAS`);
        }
      }
      return;
    }

    if (this.player.kickTime > 0) return;
    if (event.code === 'KeyC') {
      if (this.charging && this.chargeKind === 'shot' && this.shotType !== 'chip') {
        this.shotType = 'finesse';
        this.updateChargeUI();
      }
      return;
    }
    if (!this.resetIn && !this.charging && !this.activeSkill && !this.match.setPiece) {
      const gesture = this.skillInput.press(event.code, this.keys, this.gameTime);
      if (gesture && !(gesture.type === 'nutmeg' && !this.trainingDummy.group.visible) && this.startSkill(gesture)) return;
    }
    if (this.resetIn || this.charging || this.activeSkill) return;
    if (event.code === 'KeyD') {
      const standing = { position: this.player.position, direction: this.player.direction, velocity: new THREE.Vector3() };
      const plan = aerialStrikePlan(this.ball, standing, this.keys,
        ['corner_cross', 'practice_cross', 'cross'].includes(this.ball.flightType));
      if (plan) {
        const input = this.directionInput();
        const direction = ['volley', 'half_volley'].includes(plan.type) && input.lengthSq() > .001
          ? input.normalize() : plan.direction;
        this.queueAction(plan.type, .72, direction, { delay: plan.delay, aerial: true });
      } else {
        this.beginCharge('shot', 'KeyD');
      }
      return;
    }

    const opponentHasBall = this.practiceMode === 'match' && this.match.owner &&
      this.match.teamOf(this.match.owner) === 'opponent' && !this.match.setPiece;
    if (opponentHasBall) {
      if (event.code === 'KeyS') {
        this.match.tryTackle(this.player, this.ball, this);
        return;
      }
      if (event.code === 'KeyA') {
        this.match.trySlideTackle(this.player, this.ball, this);
        return;
      }
    }

    const actions = { KeyS: 'pass', KeyW: 'through', KeyA: 'cross' };
    const action = actions[event.code];
    if (action) this.beginCharge(action, event.code);
  }

  beginCharge(kind = 'shot', key = 'KeyD', options = {}) {
    if (this.practiceMode === 'match' && this.match.setPiece && this.match.setPiece.team === 'opponent') {
      this.notify('RAKİP DURAN TOP KULLANIYOR'); return false;
    }
    if (this.practiceMode === 'match' && this.match.owner && this.match.teamOf(this.match.owner) === 'opponent') {
      this.notify('ÖNCE TOPU KAZAN · S MÜDAHALE · A KAY'); return false;
    }
    const preparingFreeKick = this.practiceMode === 'free_kick' && this.practicePhase === 'ready' &&
      this.player === this.primaryPlayer && Boolean(this.setPieceAnchor);
    const matchSetPieceReady = this.practiceMode === 'match' && Boolean(this.match.setPiece) &&
      this.match.setPiece.team === 'own';

    // Throw-in only allows passes (S/W/A converted to lob_pass / through)
    if (matchSetPieceReady && this.match.setPiece.type === 'throw_in' && kind === 'shot') {
      kind = 'lob_pass';
    }

    if (this.ball.scored && !preparingFreeKick) {
      this.notify('GOL OLDU · YENİDEN BAŞLIYOR'); return false;
    }
    if (!this.ball.wasControlled && !preparingFreeKick && !matchSetPieceReady && this.ball.distanceFrom(this.player) > 1.8) {
      const visible = this.actors.filter(a => a.group.visible);
      if (visible.length > 1) {
        const closest = visible.reduce((best, a) =>
          this.ball.distanceFrom(a) < this.ball.distanceFrom(best) ? a : best, visible[0]);
        if (closest !== this.player && this.ball.distanceFrom(closest) < this.ball.distanceFrom(this.player)) {
          this.selectActor(closest, false);
        }
      }
    }

    if (preparingFreeKick) {
      this.freeKickCurlInput = 0;
      const upPressed = this.keys.has('ArrowUp') || (this.touchVector.active && this.touchVector.y < -.4);
      const downPressed = this.keys.has('ArrowDown') || (this.touchVector.active && this.touchVector.y > .4);
      this.freeKickHeightInput = upPressed ? -1 : downPressed ? 1 : 0;
    }

    const giveAndGo = (kind === 'through' && this.keys.has('KeyC')) || (kind === 'pass' && this.keys.has('KeyC') && this.keys.has('KeyW'));

    this.receiveRun = null;
    this.charging = true;
    this.queuedReleaseOnReach = false;
    const inStrikeReach = !this.ball.scored && this.ball.distanceFrom(this.player) < 1.18 &&
      this.ball.position.y < .65 && this.ball.kickCooldown <= 0;
    this.preChargeApproach = !inStrikeReach && !preparingFreeKick && !matchSetPieceReady;
    if (this.keys.has('KeyQ') && kind === 'pass') kind = 'lob_pass';
    else if (this.keys.has('KeyC') && kind === 'pass') kind = 'driven_pass';
    else if (matchSetPieceReady && this.match.setPiece.type === 'throw_in' && kind === 'pass') kind = 'lob_pass';
    else if (matchSetPieceReady && this.match.setPiece.type === 'goal_kick' && kind === 'cross') kind = 'lob_pass';
    if (this.keys.has('KeyQ') && kind === 'through') kind = 'lob_through';
    this.chargeKind = kind;
    this.chargeKey = key;
    this.chargeOptions = { ...options, giveAndGo };
    this.shotType = this.keys.has('KeyQ') ? 'chip' : this.keys.has('KeyC') ? 'finesse' : 'shot';
    this.shotDirection.copy(this.intendedDirection());
    this.aimSelected = this.directionInput().lengthSq() > .001;
    this.charge = 0;
    this.lastAutoFired = false;
    if (!this.preChargeApproach) this.player.holdForAction();
    this.player.setChargePose(kind, 0, this.ball.position);
    this.ballAnchor = this.ball.wasControlled && this.ball.position.y <= .35 ? this.ball.position.clone() : null;
    if (this.ballAnchor) this.ball.velocity.set(0, 0, 0);
    const corner = (kind === 'shot' && this.shotType !== 'chip' && this.practiceMode === 'corner' && this.practicePhase === 'ready') ||
      (matchSetPieceReady && this.match.setPiece.type === 'corner' && kind === 'shot' && this.shotType !== 'chip');
    this.chargeReceiver = kind !== 'shot' || corner ? this.chooseReceiver(corner ? 'corner_cross' : kind, this.shotDirection) : null;
    this.passGuideTime = 0;
    this.updatePassGuide();
    this.ui.charge.classList.toggle('is-hidden', kind !== 'shot' || corner);
    this.updateChargeUI();
    return true;
  }

  keyUp(event) {
    if (!CONTROL_KEYS.has(event.code)) return;
    this.keys.delete(event.code);
    if (this.menuOpen || !this.started || this.placingBall) return;
    if (event.code.startsWith('Arrow')) {
      if (this.charging) this.updateChargeAim();
      this.updateBufferedAim();
    }
    if (this.bufferedPass?.key === event.code) {
      this.bufferedPass.released = true;
      this.bufferedPass.releasedAt = this.gameTime;
    }
    if (event.code === this.chargeKey && this.charging) {
      event.preventDefault();
      this.releaseCharge(false);
    } else if (event.code === 'KeyZ' && !this.charging && !this.pendingAction && !this.activeSkill && !this.match.setPiece) {
      this.switchActor();
    }
  }

  shotSelection(base, power, direction, freeKick, down, blitz) {
    const aim = shotAim(this.ball.position, direction, this.goalEnd());
    const relative = this.ball.position.clone().sub(this.player.position);
    const rightSide = relative.x * -this.player.direction.z + relative.z * this.player.direction.x;
    const reverseFoot = Math.abs(this.ball.position.x - aim.targetX) > 2 && rightSide > -.3;
    let type = chargedShotType({ base, power, blitz, foot: aim.foot, reverseFoot, freeKick, down });
    if (base === 'chip' && this.practiceMode === 'penalty' && this.practicePhase === 'ready') type = 'panenka';
    const foot = type === 'trivela' ? 'outside' : type === 'finesse' ? 'inside'
      : ['free_curve', 'blitz'].includes(type) ? aim.foot : null;
    return { type, foot };
  }

  releaseCharge(automatic) {
    if (!this.charging) return;
    const preparingFreeKick = this.practiceMode === 'free_kick' && this.practicePhase === 'ready' &&
      this.player === this.primaryPlayer && Boolean(this.setPieceAnchor);
    const matchSetPieceReady = this.practiceMode === 'match' && Boolean(this.match.setPiece) &&
      this.match.setPiece.team === 'own';
    const inStrikeReach = !this.ball.scored && this.ball.distanceFrom(this.player) < 1.18 &&
      this.ball.position.y < .65 && this.ball.kickCooldown <= 0;
    if ((this.preChargeApproach || !inStrikeReach) && !preparingFreeKick && !matchSetPieceReady) {
      this.preChargeApproach = true;
      this.queuedReleaseOnReach = true;
      return;
    }
    this.updateChargeAim();
    this.charging = false;
    this.preChargeApproach = false;
    this.queuedReleaseOnReach = false;
    this.player.clearChargePose();
    this.lastAutoFired = automatic;
    const power = Math.max(.12, this.charge);
    let kind = this.chargeKind;
    const isSetPiece = ['corner', 'free_kick', 'penalty'].includes(this.practiceMode) && this.practicePhase === 'ready' && this.player === this.primaryPlayer;
    const isMatchCorner = matchSetPieceReady && this.match.setPiece.type === 'corner';
    if ((kind === 'shot' && isSetPiece && this.practiceMode === 'corner' && this.shotType !== 'chip') ||
        (kind === 'shot' && isMatchCorner && this.shotType !== 'chip')) kind = 'corner_cross';
    else if (['cross', 'practice_cross'].includes(kind) && ((isSetPiece && this.practiceMode === 'corner') || isMatchCorner)) kind = 'corner_cross';
    if (kind !== 'shot') {
      const targetActor = this.chargeReceiver || this.chooseReceiver(kind, this.shotDirection);
      if (!targetActor) {
        this.ballAnchor = null; this.ui.charge.classList.add('is-hidden'); this.passGuide.visible = false;
        this.notify('BU YÖNDE TAKIM ARKADAŞI YOK · YÖN DEĞİŞTİR');
      } else {
        const target = receiverPoint(targetActor, kind, -1, this.shotDirection);
        const options = { ...this.chargeOptions, target, targetActor, aimSelected: this.aimSelected };
        this.queueAction(kind, power, this.shotDirection, options);
      }
    } else {
      const selection = { base: this.shotType, freeKick: isSetPiece && this.practiceMode === 'free_kick',
        down: this.keys.has('ArrowDown'), blitz: this.blitzEnabled };
      const { type, foot } = this.shotSelection(selection.base, power, this.shotDirection,
        selection.freeKick, selection.down, selection.blitz);
      this.queueAction(type, power, this.shotDirection, { foot, selection });
    }
    this.chargeKey = null;
    this.chargeOptions = null;
    this.chargeReceiver = null;
    this.updatePassGuide();
  }

  queueAction(type, power, direction, options = {}) {
    const freeKickRunup = this.practiceMode === 'free_kick' && this.practicePhase === 'ready' &&
      this.player === this.primaryPlayer && Boolean(this.setPieceAnchor) && !options.aerial;
    if (this.pendingAction || (!options.aerial && !freeKickRunup && !this.ball.canKick(this.player))) {
      if (!this.pendingAction) this.notify('ÖNCE TOPA YAKLAŞ');
      this.ui.charge.classList.add('is-hidden');
      this.ballAnchor = null;
      return false;
    }
    const contactDelay = options.delay ?? (PASS_TYPES.has(type) ? PASS_CONTACT_DELAY : KICK_CONTACT_DELAY);
    this.pendingAction = {
      type, power, direction: direction.clone().normalize(), delay: freeKickRunup ? Infinity : contactDelay,
      contactDelay, runup: freeKickRunup,
      passDirection: PASS_TYPES.has(type) ? direction.clone().normalize() : null,
      foot: options.foot || null, target: options.target || null, targetActor: options.targetActor || null,
      baseTarget: options.target?.clone() || null, selection: options.selection || null, special: false,
      aerial: Boolean(options.aerial), giveAndGo: Boolean(options.giveAndGo), taps: {}, actor: this.player,
    };
    if (['corner_cross', 'practice_cross', 'cross'].includes(type) && options.target) {
      this.crossTarget = options.target.clone();
      this.autoHeader = null;
      this.autoHeaderAttempted = false;
    }
    if (freeKickRunup) {
      if (!this.freeKickSequence) this.beginFreeKickPreparation();
    } else this.player.kick(type, options.foot, contactDelay, { ballPosition: this.ball.position });
    if (options.aimSelected && SHOT_TYPES.has(type)) this.updatePendingAim(this.pendingAction, direction);
    this.ui.charge.classList.toggle('is-hidden', !SHOT_TYPES.has(type));
    if (SHOT_TYPES.has(type)) this.updatePendingUI(this.pendingAction);
    this.updatePassGuide();
    return true;
  }

  updatePendingAim(action, direction) {
    if (!action || direction.lengthSq() < .001) return;
    action.direction.copy(direction).normalize();
    if (action.selection && !action.special) {
      const selection = action.selection;
      selection.down ||= this.keys.has('ArrowDown');
      const { type, foot } = this.shotSelection(selection.base, action.power, action.direction,
        selection.freeKick, selection.down, selection.blitz);
      const changed = action.type !== type || action.foot !== foot;
      action.type = type;
      action.foot = foot;
      this.player.setKickStyle(type, foot);
      if (changed) this.updatePendingUI(action);
    }
  }

  updatePendingUI(action) {
    this.ui.chargeTitle.textContent = `${(SHOT_LABELS[action.type] || 'VURUŞ').replace(/[!·].*$/, '').trim()} · VURUŞ`;
    this.ui.chargeFill.style.width = `${Math.round(action.power * 100)}%`;
    this.ui.chargePercent.textContent = `${Math.round(action.power * 100)}%`;
    this.ui.chargeHint.textContent = action.runup ? 'KOŞARKEN ← / → İLE FALSO VER' : 'YÖN SEÇ · VURUŞ ANİMASYONU';
  }

  startSkill({ type, side = 1 }) {
    if (!SKILL_DURATIONS[type] || this.resetIn || this.activeSkill || !this.ball.canKick(this.player)) {
      if (!this.ball.canKick(this.player)) this.notify('ÇALIM İÇİN TOPA YAKLAŞ');
      return false;
    }
    if (type === 'nutmeg' && !this.trainingDummy.isAheadOf(this.player, this.ball)) {
      this.notify('BACAK ARASI: T İLE YAKINA MANKEN KOY');
      return false;
    }
    const input = this.directionInput();
    const forward = this.player.direction.clone().normalize();
    const ballDirection = type === 'nutmeg'
      ? this.trainingDummy.group.position.clone().sub(this.ball.position).setY(0).normalize()
      : forward.clone();
    this.activeSkill = {
      type, side, elapsed: 0, duration: SKILL_DURATIONS[type], released: false,
      ballDirection, movement: input.lengthSq() > .001 ? input.normalize() : forward,
    };
    this.lastSkill = type;
    this.skillInput.clearGesture();
    this.player.startSkill(type, side);
    this.notify(SKILL_LABELS[type]);
    return true;
  }

  clearInput() {
    this.keys.clear();
    this.touchVector.x = 0;
    this.touchVector.y = 0;
    this.touchVector.active = false;
    for (const btn of document.querySelectorAll('.touch-btn.is-pressed')) btn.classList.remove('is-pressed');
    this.skillInput.reset();
    this.charging = false;
    this.preChargeApproach = false;
    this.queuedReleaseOnReach = false;
    this.chargeKey = null;
    this.chargeOptions = null;
    this.aimSelected = false;
    this.ballAnchor = null;
    this.chargeReceiver = null;
    this.bufferedPass = null;
    this.player.clearChargePose();
    this.ui.charge.classList.add('is-hidden');
    if (!this.pendingAction && this.passGuideTime <= 0) this.passGuide.visible = false;
  }

  toggleBlitz() {
    this.blitzEnabled = !this.blitzEnabled;
    this.updatePracticeUI();
    this.notify(this.blitzEnabled ? 'BLITZ CURL AÇIK · C + D' : 'BLITZ KAPALI · NORMAL PLASE');
  }

  setPractice(mode) {
    if (!['free', 'free_kick', 'corner', 'penalty', 'match'].includes(mode)) return;
    if (mode === 'corner' && this.practiceMode === 'corner') this.cornerSide *= -1;
    else if (mode === 'corner') this.cornerSide = 1;
    this.practiceMode = mode;
    this.goals = 0; this.shots = 0;
    if (mode === 'match') this.match.start(this);
    this.resetRound();
    const labels = { free: 'SERBEST ANTRENMAN', free_kick: 'FRİKİK ANTRENMANI', penalty: 'PENALTI ANTRENMANI',
      match: 'ANTRENMAN MAÇI', corner: this.cornerSide > 0 ? 'SAĞ KORNER' : 'SOL KORNER' };
    this.notify(labels[mode]);
  }

  updatePracticeUI() {
    const labels = { free: 'SERBEST ANTRENMAN', corner: this.cornerSide > 0 ? 'SAĞ KORNER' : 'SOL KORNER',
      free_kick: 'FRİKİK', penalty: 'PENALTI', match: 'ANTRENMAN MAÇI' };
    this.ui.practiceName.textContent = labels[this.practiceMode];
    this.ui.practiceHint.textContent = this.practiceMode === 'corner'
      ? 'D VEYA A İLE İÇERİDEKİ OYUNCUYA ORTA · YENİDEN SEÇEREK TARAF DEĞİŞTİR'
      : this.practiceMode === 'free_kick' ? '← / → NİŞAN KAYDIR · D GÜÇ · KOŞARKEN ← / → FALSO'
      : 'DURAN TOPLAR VURULANA KADAR HAREKETSİZDİR.';
    this.ui.blitzLabel.textContent = this.blitzEnabled ? 'AÇIK' : 'KAPALI';
    this.ui.blitzButton.setAttribute('aria-pressed', String(this.blitzEnabled));
    for (const [id, mode] of [['practice-free', 'free'], ['practice-corner', 'corner'], ['practice-free-kick', 'free_kick'], ['practice-penalty', 'penalty']]) {
      document.getElementById(id).setAttribute('aria-pressed', String(this.practiceMode === mode));
    }
    this.ui.scoreLabelLeft.textContent = this.practiceMode === 'match' ? 'BİZ' : 'GOL';
    this.ui.scoreLabelRight.textContent = this.practiceMode === 'match' ? 'RAKİP' : 'ŞUT';
    this.ui.matchClock.classList.toggle('is-hidden', this.practiceMode !== 'match');
    this.ui.matchControls.classList.toggle('is-hidden', this.practiceMode !== 'match');
    this.updateScores();
  }

  beginThroughRun(actor) {
    const direction = actor.velocity.clone().setY(0);
    const speed = direction.length();
    if (speed < 1.5) return false;
    direction.normalize();
    const offset = this.ball.position.clone().sub(actor.position).setY(0);
    const ballAhead = offset.dot(direction);
    if (ballAhead < -.02) return false;
    this.receiveRun = { actor, direction, remaining: .55 };
    this.lastReceiveRun = { actor: this.actors.indexOf(actor), speed,
      ballAhead, ball: this.ball.position.toArray(), player: actor.position.toArray(),
      direction: direction.toArray() };
    actor.stopTime = 0;
    return true;
  }

  cancelLostPossession() {
    this.charging = false; this.preChargeApproach = false; this.queuedReleaseOnReach = false;
    this.chargeKey = null; this.chargeOptions = null;
    this.pendingAction = null; this.ballAnchor = null; this.chargeReceiver = null;
    this.receiveRun = null; this.bufferedPass = null;
    this.player.clearChargePose(); this.player.kickTime = 0; this.player.shielding = false;
    this.ui.charge.classList.add('is-hidden');
  }

  selectActor(actor, announce = true) {
    if (!actor.group.visible) return;
    if (this.player === actor) return;
    this.player.shielding = false;
    this.receiveRun = null;
    this.player.setPov(false);
    this.player.markers.visible = false;
    this.player = actor;
    this.povWatchRemaining = this.ball.wasControlled ? 0 : Math.max(this.povWatchRemaining, 1.5);
    actor.setPov(this.effectiveCameraMode() === 'pov');
    if (this.autoHeader && actor === this.runner) {
      this.autoHeader = null;
      this.autoHeaderAttempted = false;
      actor.kickTime = 0;
    }
    this.updateCamera(1, true);
    if (announce) this.notify(this.practiceMode === 'match' ? 'OYUNCU DEĞİŞTİRİLDİ' : actor === this.runner ? 'CEZA SAHASI OYUNCUSU' : actor === this.support ? 'DESTEK OYUNCUSU' : 'ANA OYUNCU');
  }

  switchActor() {
    const visible = this.actors.filter((actor) => actor.group.visible);
    if (visible.length < 2) { this.notify('BU MODDA TEK OYUNCU'); return; }
    const next = (visible.indexOf(this.player) + 1) % visible.length;
    this.selectActor(visible[next]);
  }

  placeActor(actor, x, z, dx = 0, dz = -1) {
    actor.position.set(x, 0, z);
    actor.velocity.set(0, 0, 0);
    actor.direction.set(dx, 0, dz).normalize();
    actor.group.rotation.y = Math.atan2(-actor.direction.x, -actor.direction.z);
  }

  start() {
    this.started = true;
    this.setMenu(false);
  }

  setMenu(open) {
    if (open) {
      this.clearInput();
      this.setMenuPage('home');
    }
    this.menuOpen = open;
    this.ui.menu.classList.toggle('is-hidden', !open);
    this.ui.menu.setAttribute('aria-hidden', String(!open));
    this.ui.start.querySelector('span').textContent = this.started ? 'OYUNA DEVAM ET' : 'ANTRENMANA BAŞLA';
    this.lastFrame = 0;
    this.accumulator = 0;
    if (!open) this.focusGame();
  }

  setMenuPage(page) {
    this.menuPage = page;
    const sections = { home: this.ui.menuHome, practice: this.ui.practicePanel, guide: this.ui.guide, skills: this.ui.skillsPanel };
    for (const [name, element] of Object.entries(sections)) {
      element.classList.toggle('is-hidden', name !== page);
      element.setAttribute('aria-hidden', String(name !== page));
    }
    this.guideOpen = page === 'guide';
    this.skillGuideOpen = page === 'skills';
    this.ui.guideButton.setAttribute('aria-expanded', String(this.guideOpen));
    this.ui.skillsButton.setAttribute('aria-expanded', String(this.skillGuideOpen));
  }

  setGuide(open) { this.setMenuPage(open ? 'guide' : 'home'); }
  setSkillsGuide(open) { this.setMenuPage(open ? 'skills' : 'home'); }

  toggleDummy() {
    const visible = this.trainingDummy.toggle(this.player);
    this.notify(visible ? 'ANTRENMAN MANKENİ AÇIK' : 'MANKEN KAPALI');
  }

  notify(message) {
    clearTimeout(this.toastTimer);
    this.ui.toast.textContent = message;
    this.ui.toast.classList.add('show');
    this.toastTimer = setTimeout(() => this.ui.toast.classList.remove('show'), 1900);
  }

  updateScores() {
    const match = this.practiceMode === 'match';
    this.ui.goals.textContent = pad(match ? this.match.score[0] : this.goals);
    this.ui.shots.textContent = pad(match ? this.match.score[1] : this.shots);
    if (match) {
      const seconds = Math.floor(this.match.clock);
      this.ui.matchClock.textContent = `${pad(Math.floor(seconds / 60))}:${pad(seconds % 60)}`;
    }
  }

  updateChargeUI() {
    const percent = Math.round(this.charge * 100);
    this.ui.chargeFill.style.width = `${percent}%`;
    this.ui.chargePercent.textContent = `${percent}%`;
    const names = { pass: 'PAS', driven_pass: 'SERT PAS', short_pass: 'KISA PAS', through: 'ARA PAS', lob_pass: 'HAVADAN PAS', lob_through: 'HAVADAN ARA PAS', cross: 'ORTA', practice_cross: 'ORTA' };
    const name = this.chargeKind !== 'shot' ? names[this.chargeKind] :
      this.shotType === 'chip' ? 'AŞIRTMA'
      : (this.practiceMode === 'corner' && this.practicePhase === 'ready') || (this.practiceMode === 'match' && this.match.setPiece?.type === 'corner') ? 'KORNER' : this.shotType === 'finesse'
        ? (this.blitzEnabled ? 'BLITZ CURL' : 'PLASE')
      : this.practiceMode === 'free_kick' && this.practicePhase === 'ready' ? 'FRİKİK' : 'ŞUT';
    this.ui.chargeTitle.textContent = `${name} GÜCÜ`;
    this.ui.chargeHint.textContent = this.preChargeApproach
      ? 'TOPA KOŞUYOR · VARINCA VURACAK'
      : this.practiceMode === 'free_kick' && this.practicePhase === 'ready'
      ? 'BIRAK · KOŞARKEN ← / → FALSO VER'
      : this.chargeKind === 'shot' && this.shotType !== 'chip' && ((this.practiceMode === 'corner' && this.practicePhase === 'ready') || (this.practiceMode === 'match' && this.match.setPiece?.type === 'corner'))
      ? 'İÇERİDEKİ TAKIM ARKADAŞINA ORTA' : 'BIRAK VEYA DOLUNCA OTOMATİK VUR';
  }

  resetRound() {
    this.lastDribbleTouch = 0;
    this.resetIn = 0;
    this.pendingMatchSetPiece = null;
    this.charging = false;    this.resetIn = 0;
    this.pendingMatchSetPiece = null;
    this.charging = false;
    this.preChargeApproach = false;
    this.queuedReleaseOnReach = false;
    this.pendingAction = null;
    this.activeSkill = null;
    this.lastReception = null;
    this.lastAction = null;
    this.lastPassReceiver = null;
    this.lastShotOptions = null;
    this.bufferedPass = null;
    this.firstTouchCount = 0;
    this.lastFirstTouch = null;
    this.skillInput.reset();
    this.charge = 0; this.chargeKey = null; this.chargeOptions = null; this.aimSelected = false;
    this.ballAnchor = null; this.setPieceAnchor = null; this.freeKickSequence = null;
    this.freeKickAimOffset = 0; this.freeKickCurlInput = 0; this.freeKickHeightInput = 0;
    this.receiveRun = null; this.triggeredRunner = null; this.lastReceiveRun = null;
    this.chargeReceiver = null; this.passReceiver = null; this.passTarget = null; this.passKind = null; this.passRunDirection = null;
    this.passGuideTime = 0; this.passGuide.visible = false;
    if (this.freeKickGuide) this.freeKickGuide.visible = false;
    this.placingBall = false; this.ui.placementHint.classList.add('is-hidden');
    this.povWatchRemaining = 0; this.freeKickViewTime = 0; this.freeKickTravelled = 0; this.shotPeak = 0;
    this.crossTarget = null; this.autoHeader = null; this.autoHeaderAttempted = false;
    this.practicePhase = 'ready';
    this.ui.charge.classList.add('is-hidden');
    this.player.setPov(false);
    this.match.setVisible(false);
    for (const actor of this.actors) { actor.reset(); actor.group.visible = false; actor.markers.visible = false; }
    this.player = this.primaryPlayer;
    this.ball.reset();
    this.ball.matchMode = this.practiceMode === 'match';
    this.wall.hide();
    this.trainingDummy.group.visible = false;

    if (this.practiceMode === 'match') {
      this.match.setVisible(true);
      this.match.kickoff(this);
    } else {
      this.primaryPlayer.group.visible = true;
      this.runner.group.visible = true;
      this.support.group.visible = true;
      this.primaryPlayer.setPov(this.effectiveCameraMode() === 'pov');
      this.runner.markers.visible = false; this.support.markers.visible = false;
      this.match.awayKeeper.reset();
      this.match.awayKeeper.player.group.visible = true;
      this.placeActor(this.runner, 2.1, -43.2);
      this.placeActor(this.support, -9, -30, 1, -1);
      if (this.practiceMode === 'free') this.placeActor(this.support, -6, -46.5);
      if (this.practiceMode === 'corner') {
        const side = this.cornerSide;
        this.placeActor(this.primaryPlayer, side * 33.05, -51.2, -side, .12);
        this.ball.position.set(side * 33.55, .11, -51.9);
        this.placeActor(this.runner, side * 2.1, -43.2);
        this.placeActor(this.support, side * 27, -47.8, -side, 0);
      } else if (this.practiceMode === 'free_kick') {
        this.ball.position.copy(this.freeKickPosition);
        this.placeSetPiecePlayer();
        this.placeActor(this.runner, -8, -43.2);
        this.placeActor(this.support, 12, -43, -1, 0);
        this.wall.place(this.ball.position, -1);
      } else if (this.practiceMode === 'penalty') {
        this.ball.position.set(0, .11, -41.5);
        this.placeSetPiecePlayer();
        this.placeActor(this.runner, -12, -31.5);
        this.placeActor(this.support, 12, -31.5);
      }
      if (['corner', 'free_kick', 'penalty'].includes(this.practiceMode)) this.setPieceAnchor = this.ball.position.clone();
      if (this.practiceMode === 'free_kick') this.beginFreeKickPreparation();
      this.ball.syncMesh();
    }
    this.wasMovingInput = false;
    this.stadium.reset();
    this.povYaw = 0; this.povPitch = POV_BASE_PITCH; this.povControlYaw = 0;
    this.cameraTrack = 'player';
    this.updatePracticeUI();
    this.updateCamera(1, true);
  }

  freeKickAimForward() {
    const anchor = this.setPieceAnchor || this.ball.position;
    const forward = new THREE.Vector3(this.freeKickAimOffset - anchor.x, 0, -52.5 - anchor.z).normalize();
    if (forward.lengthSq() < .01) forward.set(0, 0, -1);
    return forward;
  }

  placeSetPiecePlayer() {
    const forward = this.practiceMode === 'free_kick'
      ? this.freeKickAimForward()
      : new THREE.Vector3(-this.ball.position.x, 0, -52.5 - this.ball.position.z).normalize();
    if (forward.lengthSq() < .01) forward.set(0, 0, -1);
    const right = new THREE.Vector3(-forward.z, 0, forward.x);
    const forwardOffset = this.practiceMode === 'free_kick' ? FREE_KICK_CONTACT_FORWARD : 1.02;
    const sideOffset = this.practiceMode === 'free_kick' ? FREE_KICK_CONTACT_SIDE : .48;
    const position = this.ball.position.clone().addScaledVector(forward, -forwardOffset).addScaledVector(right, -sideOffset);
    this.placeActor(this.primaryPlayer, position.x, position.z, forward.x, forward.z);
    this.primaryPlayer.holdForAction();
  }

  beginFreeKickPreparation() {
    if (this.practiceMode !== 'free_kick' || this.practicePhase !== 'ready') return;
    const forward = this.freeKickAimForward();
    const right = new THREE.Vector3(-forward.z, 0, forward.x);
    const strike = this.ball.position.clone().addScaledVector(forward, -FREE_KICK_CONTACT_FORWARD)
      .addScaledVector(right, -FREE_KICK_CONTACT_SIDE).setY(0);
    const setup = this.ball.position.clone().addScaledVector(forward, -3.75).addScaledVector(right, -1.05).setY(0);
    this.freeKickSequence = { phase: 'backing', elapsed: 0, start: this.primaryPlayer.position.clone(),
      setup, strike, forward };
  }

  updateFreeKickAim(dt) {
    if (this.practiceMode !== 'free_kick' || this.practicePhase !== 'ready' || this.placingBall) return;
    const keyLr = Number(this.keys.has('ArrowRight')) - Number(this.keys.has('ArrowLeft'));
    const lr = this.touchVector.active && Math.abs(this.touchVector.x) > .18 ? this.touchVector.x : keyLr;
    if (this.charging || this.pendingAction?.runup || this.freeKickSequence?.phase === 'approach') {
      if (lr !== 0) {
        this.freeKickCurlInput = THREE.MathUtils.clamp(this.freeKickCurlInput + lr * 2.6 * dt, -1, 1);
      }
      if (this.keys.has('ArrowUp') || (this.touchVector.active && this.touchVector.y < -.4)) this.freeKickHeightInput = -1;
      else if (this.keys.has('ArrowDown') || (this.touchVector.active && this.touchVector.y > .4)) this.freeKickHeightInput = 1;
      return;
    }
    if (lr === 0) return;
    this.freeKickAimOffset = THREE.MathUtils.clamp(this.freeKickAimOffset + lr * 5.2 * dt, -7.8, 7.8);
    const forward = this.freeKickAimForward();
    const right = new THREE.Vector3(-forward.z, 0, forward.x);
    if (this.freeKickSequence) {
      this.freeKickSequence.forward.copy(forward);
      this.freeKickSequence.strike.copy(this.ball.position).addScaledVector(forward, -FREE_KICK_CONTACT_FORWARD)
        .addScaledVector(right, -FREE_KICK_CONTACT_SIDE).setY(0);
      this.freeKickSequence.setup.copy(this.ball.position).addScaledVector(forward, -3.75)
        .addScaledVector(right, -1.05).setY(0);
      if (this.freeKickSequence.phase === 'ready') {
        this.primaryPlayer.position.copy(this.freeKickSequence.setup);
      }
    }
  }

  updateFreeKickMotion(dt) {
    const sequence = this.freeKickSequence;
    const actor = this.primaryPlayer;
    if (!sequence || this.practiceMode !== 'free_kick' || this.practicePhase !== 'ready' ||
        this.player !== actor || sequence.phase === 'strike') return false;
    if (sequence.phase === 'ready' && this.pendingAction?.runup) {
      sequence.phase = 'approach'; sequence.elapsed = 0;
      sequence.approachStart = actor.position.clone();
    }
    const previous = actor.position.clone();
    if (sequence.phase === 'backing' || sequence.phase === 'approach') {
      const backing = sequence.phase === 'backing';
      actor.backpedaling = backing;
      sequence.elapsed += dt;
      const duration = backing ? FREE_KICK_BACK_SECONDS : FREE_KICK_APPROACH_SECONDS;
      const progress = THREE.MathUtils.clamp(sequence.elapsed / duration, 0, 1);
      const ease = progress * progress * (3 - 2 * progress);
      actor.position.lerpVectors(backing ? sequence.start : sequence.approachStart,
        backing ? sequence.setup : sequence.strike, ease);
      actor.velocity.copy(actor.position).sub(previous).divideScalar(dt);
      actor.speed = Math.hypot(actor.velocity.x, actor.velocity.z);
      actor.face(sequence.forward.x, sequence.forward.z, dt);
      actor.updateAnimation(dt);
      if (progress >= 1) {
        actor.holdForAction();
        actor.backpedaling = false;
        if (backing) { sequence.phase = 'ready'; sequence.elapsed = 0; }
        else {
          sequence.phase = 'strike'; sequence.elapsed = 0;
          const action = this.pendingAction;
          if (action?.runup) {
            action.runup = false; action.delay = action.contactDelay;
            actor.kick(action.type, action.foot, action.contactDelay, { freeKick: SHOT_TYPES.has(action.type), ballPosition: this.ball.position });
          }
        }
      }
    } else {
      actor.backpedaling = false;
      actor.holdForAction();
      actor.face(sequence.forward.x, sequence.forward.z, dt);
      actor.updateAnimation(dt);
    }
    return true;
  }

  moveFreeKickBall(dt) {
    this.freeKickSequence = null;
    this.freeKickAimOffset = 0;
    this.primaryPlayer.backpedaling = false;
    const motion = this.directionInput();
    this.ball.position.x = THREE.MathUtils.clamp(this.ball.position.x + motion.x * 7 * dt, -30, 30);
    this.ball.position.z = THREE.MathUtils.clamp(this.ball.position.z + motion.z * 7 * dt, -49, -5);
    this.ball.position.y = .11;
    this.ball.velocity.set(0, 0, 0);
    this.setPieceAnchor = this.ball.position.clone();
    this.placeSetPiecePlayer();
    this.wall.place(this.ball.position, -1);
    this.ball.syncMesh();
  }

  cycleCamera(step = 1) {
    const current = CAMERA_MODES.indexOf(this.cameraMode);
    this.setCamera(CAMERA_MODES[(current + step + CAMERA_MODES.length) % CAMERA_MODES.length]);
  }

  setCamera(mode, quiet = false) {
    this.cameraMode = mode;
    const pov = this.effectiveCameraMode() === 'pov';
    document.getElementById('game').classList.toggle('camera-pov', pov);
    this.renderer.domElement.style.cursor = 'default';
    this.player.setPov(pov);
    for (const actor of this.actors) if (actor !== this.player) actor.markers.visible = false;
    this.camera.fov = pov ? 100 : mode === 'behind' ? 52 : 47;
    this.camera.up.set(0, 1, 0);
    this.camera.updateProjectionMatrix();
    this.ui.cameraLabel.textContent = CAMERA_LABELS[mode];
    for (const camera of CAMERA_MODES) document.getElementById(`camera-${camera}`).setAttribute('aria-pressed', String(mode === camera));
    this.ui.movementHint.textContent = mode === 'side'
      ? 'YANDAN: → İLERİ · FRİKİKTE: ← / → NİŞAN KAYDIR'
      : '↑ İLERİ · ↓ GERİ · ← SOL · → SAĞ';
    this.ui.cameraButton.setAttribute('aria-label', `Kamerayı değiştir: şu an ${CAMERA_LABELS[mode].toLocaleLowerCase('tr-TR')}`);
    this.updateCamera(1, true);
    if (!quiet) this.notify(pov ? 'POV · OTOMATİK BAKIŞ' : `${CAMERA_LABELS[mode]} KAMERA`);
  }

  resize() {
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
  }

  updateCamera(dt, snap = false) {
    let desiredPosition, desiredLook, desiredFov;
    const active = this.effectiveCameraMode();
    if (this.activeCamera !== active || this.player.isPov !== (active === 'pov')) {
      this.activeCamera = active;
      this.player.setPov(active === 'pov');
      for (const actor of this.actors) if (actor !== this.player) actor.markers.visible = false;
      document.getElementById('game').classList.toggle('camera-pov', active === 'pov');
    }
    if (active === 'free_kick') {
      const anchor = this.setPieceAnchor || this.ball.position;
      const aimX = this.placingBall ? 0 : this.freeKickAimOffset;
      const initial = freeKickView(anchor, this.ball, this.camera.aspect, -1, 0, aimX);
      if (this.practicePhase !== 'ready') {
        const travelled = this.ball.position.clone().sub(anchor).setY(0).dot(initial.forward);
        this.freeKickTravelled = Math.max(this.freeKickTravelled, travelled);
      }
      const view = freeKickView(anchor, this.ball, this.camera.aspect, -1, this.freeKickTravelled, aimX);
      desiredPosition = view.eye; desiredLook = view.look; desiredFov = view.fov;
      this.cameraTrack = this.practicePhase === 'ready' ? 'player' : 'ball';
    } else if (active === 'pov') {
      const watching = this.povWatchRemaining > 0 && !this.ball.wasControlled;
      this.cameraTrack = watching ? 'ball' : 'player';
      const view = automaticPovView(this.player, this.ball, watching, this.camera.aspect, this.goalEnd());
      this.povControlYaw = view.controlYaw;
      const alpha = snap ? 1 : 1 - Math.exp(-(watching ? 9 : 12) * dt);
      this.povYaw = approachAngle(this.povYaw, view.yaw, alpha);
      this.povPitch += (view.pitch - this.povPitch) * alpha;
      desiredFov = view.fov;
      desiredPosition = view.eye;
      const horizontal = Math.cos(this.povPitch);
      const lookDirection = new THREE.Vector3(-Math.sin(this.povYaw) * horizontal, Math.sin(this.povPitch), -Math.cos(this.povYaw) * horizontal);
      desiredLook = desiredPosition.clone().addScaledVector(lookDirection, 8);
    } else if (active === 'behind') {
      const shotFlight = this.povWatchRemaining > 0 && !this.ball.wasControlled;
      this.cameraTrack = shotFlight ? 'ball' : 'player';
      desiredFov = 52;
      if (this.practiceMode === 'corner' && this.player !== this.runner) {
        const side = this.cornerSide;
        desiredPosition = new THREE.Vector3(side * 23, 24, -22);
        desiredLook = new THREE.Vector3(side * 14, .5, -48);
      } else {
        const lead = shotFlight ? THREE.MathUtils.clamp((this.player.position.z - this.ball.position.z) * .32, -3, 7) : 0;
        const lookX = shotFlight ? THREE.MathUtils.lerp(this.player.position.x, this.ball.position.x, .25) : this.player.position.x * .86;
        desiredPosition = new THREE.Vector3(
          THREE.MathUtils.clamp(this.player.position.x * .90, -35, 35),
          7.0 + Math.min(this.player.speed * .035, .25),
          THREE.MathUtils.clamp(this.player.position.z + 12.6 - lead * .25, -54, 54),
        );
        desiredLook = new THREE.Vector3(lookX, .9 + (shotFlight ? Math.min(.55, this.ball.position.y * .18) : 0), this.player.position.z - 12.8 - lead);
      }
    } else {
      const ballSpeed = this.ball.velocity.length();
      const trackBall = !this.ball.wasControlled && (this.ball.kickCooldown > 0 || ballSpeed > 2 || this.ball.scored || this.resetIn > 0);
      this.cameraTrack = trackBall ? 'ball' : 'player';
      const focus = trackBall ? this.ball.position : this.player.position;
      if (this.practiceMode === 'corner' && this.player !== this.runner) {
        const side = this.cornerSide;
        desiredPosition = new THREE.Vector3(side * 23, 24, -22);
        desiredLook = new THREE.Vector3(side * 14, .5, -48);
        desiredFov = 45;
      } else {
        const view = broadcastView(focus, this.camera.aspect);
        desiredPosition = view.eye; desiredLook = view.look; desiredFov = view.fov;
      }
    }
    const smoothing = snap || active === 'pov' ? 1
      : 1 - Math.exp(-(active === 'free_kick' ? 12 : active === 'behind' ? 4.5 : 5) * dt);
    this.camera.position.lerp(desiredPosition, smoothing);
    this.cameraLook.lerp(desiredLook, smoothing);
    this.camera.fov += (desiredFov - this.camera.fov) * smoothing;
    this.camera.updateProjectionMatrix();
    this.camera.lookAt(this.cameraLook);
    this.camera.updateMatrixWorld(true);
    const height = Math.max(1, this.container.clientHeight);
    const distance = Math.max(1, this.camera.position.distanceTo(this.ball.position));
    const pixels = .22 * height / (2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) * distance);
    this.ball.mesh.scale.setScalar(active === 'side' ? THREE.MathUtils.clamp(4.5 / pixels, 1, 1.35) : 1);
  }

  updatePracticeActors(dt) {
    const isLooseRebound = !this.ball.wasControlled && !this.ball.scored && !this.ball.outOfPlay &&
      !this.passReceiver && this.ball.kickCooldown <= 0 &&
      !(this.setPieceAnchor && this.practicePhase === 'ready');
    const visible = this.actors.filter(a => a.group.visible);
    const closestToLoose = isLooseRebound && visible.length
      ? visible.reduce((best, a) => this.ball.distanceFrom(a) < this.ball.distanceFrom(best) ? a : best, visible[0])
      : null;

    const ballFree = !this.ball.wasControlled && !this.ball.scored && !this.ball.outOfPlay;
    const ballFree = !this.ball.wasControlled && !this.ball.scored && !this.ball.outOfPlay;
    for (const actor of this.actors) {
      if (!actor.group.visible || actor === this.player) continue;
      let motion = new THREE.Vector3();
      let target = actor === this.passReceiver ? this.passTarget?.clone()
        : actor === this.runner ? this.crossTarget : null;
      if (!target && actor === closestToLoose) {
        target = this.ball.position.clone().addScaledVector(this.ball.velocity, .22).setY(0);
      }
      if (!target && ballFree && actor !== closestToLoose) {
        const seed = actor.animSeed || 0;
        const angle = (seed * 6.28) % 6.28;
        const radius = 2.6 + ((seed * 1.7) % 1.4);
        const away = new THREE.Vector3(Math.cos(angle), 0, Math.sin(angle)).multiplyScalar(radius);
        target = this.ball.position.clone().add(away).setY(0);
        actor.avoidBallFor(.5);
      }
      if (target && actor === this.passReceiver && this.passKind === 'pass' && this.ball.wasControlled === false) {
        actor.requestBall(.4);
      }
      if (!target && ballFree && actor !== closestToLoose) {
        const away = actor.position.clone().sub(this.ball.position).setY(0);
        if (away.lengthSq() < 9) { away.normalize().multiplyScalar(3.5); target = actor.position.clone().add(away); actor.avoidBallFor(.5); }
        else if (Math.random() < .01) actor.requestBall(.6);
      }
      if (target && actor === this.passReceiver && this.passKind === 'pass' && this.ball.wasControlled === false) {
        actor.requestBall(.4);
      }
      if (!target && this.triggeredRunner?.actor === actor && this.triggeredRunner.remaining > 0) {
        target = actor.position.clone().addScaledVector(this.triggeredRunner.direction, 10).setY(0);
      }
      if (target && actor === this.passReceiver && this.passRunDirection && this.passKind?.includes('through')) {
        target = throughRunTarget(target, this.passRunDirection, this.ball.velocity);
      }
      if (!target && this.practiceMode === 'free' && this.lastPassReceiver !== null) {
        const reference = this.passReceiver?.position || this.player.position;
        const end = shotAim(reference, this.player.direction).end;
        const lane = actor === this.runner ? 7 : actor === this.support ? -7 : 0;
        target = new THREE.Vector3(THREE.MathUtils.clamp(reference.x * .25 + lane, -28, 28), 0,
          THREE.MathUtils.clamp(reference.z + end * 5, -49, 49));
      }
      if (target && !this.ball.scored) {
        motion.copy(target).sub(actor.position).setY(0);
        if (motion.length() > .35) motion.normalize(); else motion.set(0, 0, 0);
      }
      const facing = this.bufferedFacing(actor);
      actor.update(dt, motion.x, motion.z, true, false, facing, false, actor.kickTime > 0);
      actor.markers.visible = false;
    }
  }

  finishKick(action) {
    const actor = action.actor || this.player;
    if (actor === this.player) { this.ballAnchor = null; this.ui.charge.classList.add('is-hidden'); }
    if (PASS_TYPES.has(action.type) && action.targetActor) {
      const end = this.practiceMode === 'match' ? this.match.attackEnd(actor) : -1;
      const eligible = selectReceiver(actor, [actor, action.targetActor],
        action.passDirection || action.direction, action.type, end);
      if (!eligible) {
        this.passGuide.visible = false;
        this.notify('ALICI YÖNDEN ÇIKTI · PASI YENİDEN DENE');
        return false;
      }
      action.target = receiverPoint(action.targetActor, action.type, end, action.passDirection);
    }
    if (SHOT_TYPES.has(action.type)) {
      if (this.practiceMode === 'free_kick' && this.practicePhase === 'ready' && actor === this.primaryPlayer) {
        const curlDir = this.freeKickCurlInput !== 0
          ? -this.freeKickCurlInput * 1.45
          : (action.type === 'blitz' ? Math.sign(this.freeKickAimOffset || 1) * 2.1 : 0);
        const heightMod = this.freeKickHeightInput < 0 ? .55 : this.freeKickHeightInput > 0 ? 2.45 : (1.15 + action.power * 1.65);
        action.shotOptions = {
          manualAim: true,
          targetX: this.freeKickAimOffset,
          goalHeight: heightMod,
          manualSpin: curlDir,
          goalEnd: -1,
          allowMiss: true,
        };
      } else {
        let aim = action.direction;
        action.shotOptions = shotPlacement(this.ball.position, aim, action.power, action.type,
          this.practiceMode === 'match' ? this.match.attackEnd(actor) : null,
          Math.random, { speed: actor.speed, direction: actor.direction });
      }
      this.lastShotOptions = { ...action.shotOptions };
    }
    if (!this.ball.kick(actor, action)) {
      this.notify('TEMAS KAÇTI · TOPA DAHA YAKIN VUR');
      this.passGuide.visible = false;
      return false;
    }
    actor.setKickStyle(action.type, this.ball.strikeFoot);
    if (actor === this.player) this.povWatchRemaining = 2.8;
    this.lastAction = action.type;
    this.lastKickDirection.copy(this.ball.velocity).setY(0).normalize();
    if (action.targetActor) {
      this.passReceiver = action.targetActor;
      this.passTarget = action.target.clone();
      this.passKind = action.type;
      this.passRunDirection = action.type.includes('through')
        ? (action.passDirection || action.direction).clone().setY(0).normalize() : null;
      this.passGuideTime = 1.8;
      this.lastPassReceiver = this.actors.indexOf(action.targetActor);
      if (action.giveAndGo) {
        const end = this.practiceMode === 'match' ? this.match.attackEnd(actor) : -1;
        this.triggeredRunner = { actor, direction: new THREE.Vector3(0, 0, end), remaining: 2.2 };
      }
    } else {
      this.passReceiver = null; this.passTarget = null; this.passKind = null; this.passRunDirection = null; this.passGuideTime = 0;
    }
    if (SHOT_TYPES.has(action.type)) {
      this.shots += 1;
      this.shotPeak = this.ball.position.y;
      this.updateScores();
    }
    if (this.practiceMode === 'free_kick' && this.practicePhase === 'ready') {
      this.freeKickViewTime = 2.8;
      this.freeKickTravelled = 0;
      if (this.freeKickGuide) this.freeKickGuide.visible = false;
    }
    if (['corner', 'free_kick', 'penalty'].includes(this.practiceMode)) this.practicePhase = 'live';
    if (actor !== this.player) actor.startPostPassRun(1.2);
    if (actor !== this.player) actor.startPostPassRun(1.2);
    if (this.practiceMode === 'match') this.match.onKick(actor, action);
    this.notify(SHOT_LABELS[action.type] || 'VURUŞ');
    return true;
  }

  updatePracticeBall(dt) {
    if (this.practiceMode === 'match') return;
    const receiver = this.passReceiver;
    const isCross = ['corner_cross', 'practice_cross', 'cross'].includes(this.ball.flightType);
    if (this.autoHeader) {
      this.autoHeader.delay -= dt;
      if (this.autoHeader.delay <= 0) {
        const action = this.autoHeader;
        this.autoHeader = null;
        this.finishKick(action);
      }
    } else if (receiver && !this.autoHeaderAttempted && this.player !== receiver && isCross) {
      const standing = { position: receiver.position, direction: receiver.direction, velocity: new THREE.Vector3() };
      const plan = aerialStrikePlan(this.ball, standing, new Set(), true);
      if (plan?.type === 'header') {
        this.autoHeaderAttempted = true;
        this.autoHeader = { type: 'header', power: .72, direction: plan.direction,
          delay: plan.delay, actor: receiver, aerial: true };
        receiver.kick('header', null, plan.delay, { ballPosition: this.ball.position });
      }
    }
    if (receiver && !this.autoHeader && this.ball.kickCooldown <= 0 &&
        this.ball.distanceFrom(receiver) < PASS_RECEIVE_RADIUS && this.ball.position.y < FIRST_TOUCH_MAX_HEIGHT) {
      const firstTouch = this.tryBufferedFirstTouch(receiver);
      if (firstTouch === 'played') return;
      if (!firstTouch && waitForThroughRun(this.ball, receiver)) return;
      if (this.ball.position.y >= .62) return;
      const throughRun = this.passKind?.includes('through') && receiver.speed > 1.5;
      this.ball.velocity.multiplyScalar(.12);
      this.ball.velocity.y = 0;
      this.ball.wasControlled = true;
      this.ball.receivingTime = .35;
      this.ball.flightType = null;
      this.ball.flightGravity = 9.81;
      this.selectActor(receiver, false);
      if (!throughRun || !this.beginThroughRun(receiver)) receiver.stopBall();
      this.passReceiver = null; this.passTarget = null; this.passRunDirection = null; this.crossTarget = null; this.passGuideTime = 0;
      if (firstTouch !== 'no_target' && firstTouch !== 'missed') this.notify('PAS ALINDI');
      return;
    }

    const isSetPieceReady = Boolean(this.setPieceAnchor) && this.practicePhase === 'ready';
    if (!receiver && !this.ball.wasControlled && !this.ball.scored && !this.ball.outOfPlay &&
        !isSetPieceReady && !this.pendingAction && this.ball.kickCooldown <= 0 && this.ball.position.y < .62) {
      const visible = this.actors.filter(a => a.group.visible);
      let picker = null, bestDist = PASS_RECEIVE_RADIUS;
      for (const actor of visible) {
        const d = this.ball.distanceFrom(actor);
        if (d < bestDist) { picker = actor; bestDist = d; }
      }
      if (picker) {
        this.ball.velocity.multiplyScalar(.16);
        this.ball.velocity.y = 0;
        this.ball.wasControlled = true;
        this.ball.receivingTime = .35;
        this.ball.flightType = null;
        this.ball.flightGravity = 9.81;
        this.selectActor(picker, false);
        picker.stopBall();
        this.notify('TOP KONTROLÜ');
      }
    }
  }

  looseBallInterceptPoint() {
    const pos = this.ball.position.clone().setY(0);
    const vel = this.ball.velocity.clone().setY(0);
    const speed = vel.length();
    if (speed < .5) return pos;
    const dist = pos.distanceTo(this.player.position);
    const lookAhead = THREE.MathUtils.clamp(dist / Math.max(5, speed * .75), .08, .55);
    return pos.addScaledVector(vel, lookAhead);
  }

  step(dt) {
    this.gameTime += dt;
    if (this.placingBall) {
      this.moveFreeKickBall(dt);
      this.match.awayKeeper.update(dt, this.ball);
      this.stadium.update(dt);
      this.updateCamera(dt);
      return;
    }
    if (this.triggeredRunner) {
      this.triggeredRunner.remaining -= dt;
      if (this.triggeredRunner.remaining <= 0 || this.triggeredRunner.actor === this.player) {
        this.triggeredRunner = null;
      }
    }
    this.updateFreeKickAim(dt);
    this.updateFreeKickGuide();
    this.passGuideTime = Math.max(0, this.passGuideTime - dt);
    this.povWatchRemaining = Math.max(0, this.povWatchRemaining - dt);
    this.freeKickViewTime = Math.max(0, this.freeKickViewTime - dt);
    const gesture = this.skillInput.update(dt, this.keys, this.gameTime);
    if (gesture && !this.charging && !this.pendingAction && !this.activeSkill && !this.resetIn && this.player.kickTime <= 0 && !this.match.setPiece) this.startSkill(gesture);
    const skill = this.activeSkill;
    if (skill) {
      skill.elapsed = Math.min(skill.duration, skill.elapsed + dt);
      this.player.setSkillPose(skill.type, skill.elapsed / skill.duration, skill.side);
    }
    const input = this.directionInput();
    const movingInput = input.lengthSq() > .001;
    if (this.pendingAction && movingInput && this.practiceMode !== 'free_kick') this.updatePendingAim(this.pendingAction, input);
    const sprint = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.keys.has('KeyE');
    const closeControl = this.keys.has('KeyC');
    if (this.wasMovingInput && !movingInput && this.player.speed > .8 &&
        this.ball.wasControlled && this.ball.kickCooldown <= 0 && !this.pendingAction && !skill) {
      this.player.stopBall();
    }
    this.wasMovingInput = movingInput;
    if (this.ball.wasControlled === false && this.player.speed > 1.2 && this.ball.distanceFrom(this.player) < 1.1) {
      const towardBall = this.ball.position.clone().sub(this.player.position).setY(0).normalize();
      if (towardBall.lengthSq() > .01 && this.player.direction.dot(towardBall) < .3) {
        this.player.face(towardBall.x, towardBall.z, dt * .4);
      }
    }
    const busy = this.charging || Boolean(this.pendingAction);
    const matchSetPieceSetup = this.practiceMode === 'match' && Boolean(this.match.setPiece);
    const setPieceSetup = (Boolean(this.setPieceAnchor) && this.practicePhase === 'ready' && this.player === this.primaryPlayer) || matchSetPieceSetup;
    const ownsBall = this.ball.wasControlled && (this.practiceMode !== 'match' || this.match.owner === this.player);
    this.player.shielding = Boolean(closeControl && ownsBall && !busy && !skill && !setPieceSetup);
    this.ui.shieldIndicator.classList.toggle('active', this.player.shielding && this.practiceMode === 'match');
    const locked = Boolean(this.pendingAction) || this.player.kickTime > 0 || setPieceSetup ||
      (this.practiceMode === 'match' && this.match.challenge?.actor === this.player);
    let facing = null;
    if (this.pendingAction && this.pendingAction.type !== 'bicycle') facing = this.pendingAction.target
      ? this.pendingAction.target.clone().sub(this.player.position).setY(0).normalize() : this.pendingAction.direction;
    else if (setPieceSetup && !busy && movingInput && this.practiceMode !== 'free_kick') facing = input;
    else if (this.effectiveCameraMode() === 'pov' && !locked) facing = { x: -Math.sin(this.povControlYaw), z: -Math.cos(this.povControlYaw) };
    if (this.practiceMode === 'free_kick' && this.practicePhase === 'ready' && this.freeKickSequence)
      facing = this.freeKickSequence.forward;
    if (this.practiceMode === 'match' && this.match.challenge?.actor === this.player)
      facing = this.ball.position.clone().sub(this.player.position).setY(0).normalize();
    if (this.player.shielding && this.practiceMode === 'match') {
      const nearest = this.match.opponents(this.player).reduce((best, actor) =>
        !best || actor.position.distanceToSquared(this.player.position) < best.position.distanceToSquared(this.player.position) ? actor : best, null);
      const separation = nearest ? nearest.position.distanceTo(this.player.position) : Infinity;
      this.player.shieldPressure = THREE.MathUtils.clamp((this.player.shieldPressure || 0) +
        (separation < 2.3 ? dt / 3.6 : -dt / 1.4), 0, 1);
      if (nearest && separation < 4.3) {
        const away = this.player.position.clone().sub(nearest.position).setY(0);
        if (away.lengthSq() > .01) facing = away.normalize();
      }
    } else this.player.shieldPressure = Math.max(0, (this.player.shieldPressure || 0) - dt / 1.4);

    let motion = skill?.type === 'run_around' ? skill.movement : input;
    let receiveAssist = false;
    if (this.receiveRun) {
      if (this.receiveRun.actor !== this.player || !ownsBall || busy || skill || movingInput || this.player.shielding) this.receiveRun = null;
      else if (this.receiveRun.remaining > 0) {
        motion = this.receiveRun.direction; receiveAssist = true;
        this.receiveRun.remaining = Math.max(0, this.receiveRun.remaining - dt);
      } else this.receiveRun = null;
    }
    let runnerAssist = false;
    if (this.player === this.runner && this.crossTarget && !movingInput && !busy && !skill && !this.ball.scored) {
      motion = this.crossTarget.clone().sub(this.player.position).setY(0);
      if (motion.length() > .38) { motion.normalize(); runnerAssist = true; }
      else motion.set(0, 0, 0);
    }

    const isLooseBall = !this.ball.wasControlled && !this.ball.scored && !this.ball.outOfPlay &&
      !setPieceSetup && (this.practiceMode !== 'match' || !this.match.owner);
    if (isLooseBall && !this.passReceiver && !this.charging && !this.pendingAction && this.ball.kickCooldown <= 0) {
      const visible = this.actors.filter(a => a.group.visible);
      if (visible.length > 1) {
        const closest = visible.reduce((best, a) =>
          this.ball.distanceFrom(a) < this.ball.distanceFrom(best) ? a : best, visible[0]);
        if (closest !== this.player && this.ball.distanceFrom(closest) + .65 < this.ball.distanceFrom(this.player)) {
          this.selectActor(closest, false);
        }
      }
    }

    let looseBallChase = false;
    if (isLooseBall && !movingInput && !this.pendingAction && !skill && !this.resetIn &&
        this.player !== this.passReceiver && this.ball.distanceFrom(this.player) > .75 &&
        this.ball.distanceFrom(this.player) < 32) {
      const intercept = this.looseBallInterceptPoint();
      const toBall = intercept.sub(this.player.position).setY(0);
      if (toBall.length() > .35) {
        motion = toBall.normalize();
        looseBallChase = true;
      }
    }

    if (this.charging && this.preChargeApproach) {
      const inStrikeReach = !this.ball.scored && this.ball.distanceFrom(this.player) < 1.18 &&
        this.ball.position.y < .65 && this.ball.kickCooldown <= 0;
      if (inStrikeReach) {
        this.preChargeApproach = false;
        if (this.queuedReleaseOnReach) {
          this.queuedReleaseOnReach = false;
          this.releaseCharge(false);
        }
      } else if (!movingInput) {
        const intercept = this.looseBallInterceptPoint();
        const toBall = intercept.sub(this.player.position).setY(0);
        if (toBall.length() > .3) {
          motion = toBall.normalize();
          looseBallChase = true;
        }
      }
    }

    if (!this.updateFreeKickMotion(dt)) this.player.update(dt, motion.x, motion.z,
      (sprint && !this.player.shielding) || receiveAssist || runnerAssist || looseBallChase || skill?.type === 'run_around',
      busy, facing, closeControl, locked);
    if (this.practiceMode === 'match') this.match.update(dt, this);
    else { this.updatePracticeActors(dt); this.match.awayKeeper.update(dt, this.ball); }
    if (!skill && !this.pendingAction?.aerial && (closeControl || sprint)) {
      const mode = closeControl ? 'control' : 'dummy';
      if (this.ball.receive(this.player, mode)) {
        this.lastReception = mode;
        if (mode === 'control' && this.practiceMode === 'match') this.match.transfer(this.player, this.ball, this);
        if (mode === 'control') this.player.stopBall();
        else this.player.dummyReceive();
        this.notify(mode === 'control' ? 'TOP KONTROLÜ' : 'SAHTE BIRAKMA');
      }
    }

    if (this.charging) {
      this.updateChargeAim();
      this.charge = Math.min(1, this.charge + dt / CHARGE_SECONDS);
      if (this.practiceMode === 'free_kick' && this.freeKickSequence?.phase === 'backing') this.player.clearChargePose();
      else this.player.setChargePose(this.chargeKind, this.charge, this.ball.position);
      this.updateChargeUI();
      if (this.charge >= 1 && this.chargeKind === 'shot') this.releaseCharge(true);
    }
    if (this.pendingAction) {
      this.pendingAction.delay -= dt;
      if (this.pendingAction.delay <= 0) {
        const action = this.pendingAction;
        this.pendingAction = null;
        this.finishKick(action);
      }
    }
    if (skill && !skill.released) {
      const progress = skill.elapsed / skill.duration;
      const releaseAt = skill.type === 'rainbow' ? .32
        : skill.type === 'run_around' || skill.type === 'nutmeg' ? .24 : Infinity;
      if (progress >= releaseAt) {
        const speed = skill.type === 'rainbow' ? 4.3 : skill.type === 'nutmeg' ? 7 : 6.6;
        const lift = skill.type === 'rainbow' ? 6.1 : 0;
        const direction = skill.type === 'nutmeg'
          ? this.trainingDummy.group.position.clone().sub(this.ball.position).setY(0).normalize()
          : skill.ballDirection;
        skill.released = this.ball.releaseSkill(this.player, direction, speed, lift);
      }
    }
    const dribbleDirection = movingInput ? input : this.player.direction;
    const touchPower = closeControl ? .30
      : (sprint && !this.player.shielding) ? .85
      : this.player.shielding ? .40 : .55;
    const touchCooldown = closeControl ? .18 : (sprint ? .30 : .24);
    const nearBall = this.ball.distanceFrom(this.player) < (closeControl ? .62 : .78);
    const ballSlow = Math.hypot(this.ball.velocity.x, this.ball.velocity.z) < this.player.speed + 1.2;
    if (this.ball.wasControlled === false && !this.pendingAction && !skill && !locked &&
        !this.match.setPiece && !this.setPieceAnchor &&
        this.ball.kickCooldown <= 0 && this.player.speed > .6 &&
        nearBall && ballSlow &&
        (this.gameTime - this.lastDribbleTouch) > touchCooldown) {
      const lateral = closeControl ? 0 : (Math.random() - .5) * .16;
      this.ball.dribbleTouch(this.player, dribbleDirection, touchPower, lateral);
      this.lastDribbleTouch = this.gameTime;
    }

    let carrier = this.player;
    let footDirection = locked ? null : this.effectiveCameraMode() === 'pov' && this.ball.wasControlled
      ? this.player.direction : movingInput ? input : this.ball.wasControlled ? this.player.direction : null;
    let footTarget = locked && this.ball.wasControlled && this.ballAnchor ? this.ballAnchor : null;

    if (this.pendingAction && !this.pendingAction.aerial && !this.pendingAction.runup && this.ball.wasControlled &&
        this.ball.distanceFrom(this.player) < 1.8) {
      const strikeDir = this.player.direction.clone().setY(0).normalize();
      const right = new THREE.Vector3(-strikeDir.z, 0, strikeDir.x);
      const sideSign = this.player.strikeSide === 'left' ? -.22 : .24;
      footDirection = strikeDir;
      footTarget = this.player.position.clone().addScaledVector(strikeDir, .92).addScaledVector(right, sideSign);
    }

    if (this.practiceMode === 'match') {
      if (this.match.owner && this.match.owner !== this.player) {
        carrier = this.match.owner; footDirection = carrier.direction; footTarget = null;
      } else if (!this.match.owner && !this.pendingAction) { footDirection = null; footTarget = null; }
    } else if (this.passReceiver && !this.ball.wasControlled && PASS_TYPES.has(this.ball.flightType)) {
      footDirection = null; footTarget = null;
    }
    if (this.player.shielding && carrier === this.player && this.ball.wasControlled) {
      footDirection = this.player.direction;
      const right = new THREE.Vector3(-footDirection.z, 0, footDirection.x);
      footTarget = this.player.position.clone().addScaledVector(footDirection, .72).addScaledVector(right, .16);
    }
    if (this.ball.wasControlled === false) { footDirection = null; footTarget = null; }
    if (skill && !skill.released && this.ball.wasControlled && carrier === this.player) {
      const offset = skillBallOffset(skill.type, skill.elapsed / skill.duration, skill.side);
      const forward = this.player.direction;
      footTarget = this.player.position.clone()
        .addScaledVector(forward, offset.forward)
        .addScaledVector(new THREE.Vector3(-forward.z, 0, forward.x), offset.lateral);
    }
    let event = null;
    if ((this.setPieceAnchor && this.practicePhase === 'ready') || (this.practiceMode === 'match' && this.match.setPiece)) {
      const anchor = this.practiceMode === 'match' ? this.match.setPiece.anchor : this.setPieceAnchor;
      this.ball.position.copy(anchor);
      this.ball.velocity.set(0, 0, 0);
      this.ball.syncMesh();
    } else event = this.ball.update(dt, carrier, footDirection, footTarget);
    if (this.practiceMode === 'match') this.match.afterBall(this);
    else {
      if (this.wall.update(dt, this.ball)) {
        if (PASS_TYPES.has(this.ball.flightType)) this.bufferedPass = null;
        this.notify('BARAJDAN DÖNDÜ');
      }
      if (this.match.awayKeeper.trySave(this.ball)) this.notify('KALECİ KURTARDI');
      this.updatePracticeBall(dt);
    }
    this.updateBufferedPass();
    this.updatePassGuide();
    if (skill && skill.elapsed >= skill.duration) {
      this.activeSkill = null;
      this.player.endSkill();
      if (skill.type === 'ball_roll') this.skillInput.allowAnotherRoll();
    }
    if (this.ball.netImpact) this.stadium.hitNet(this.ball.netImpact);
    this.stadium.update(dt);
    this.shotPeak = Math.max(this.shotPeak, this.ball.position.y);
    if (event === 'goal' && !this.resetIn) {
      this.goals += 1;
      if (this.practiceMode === 'match') this.match.onGoal(this.ball.scoredEnd);
      this.updateScores();
      this.notify('GOOOL!');
      this.resetIn = 4;
    } else if (event === 'out' && !this.resetIn && !this.pendingMatchSetPiece) {
      if (this.practiceMode === 'match' && this.ball.outInfo) {
        this.pendingMatchSetPiece = { timer: 1.05, outInfo: { ...this.ball.outInfo } };
      } else {
        this.notify('TOP DIŞARIDA');
        this.resetIn = 4;
      }
    }
    if (this.pendingMatchSetPiece) {
      this.pendingMatchSetPiece.timer -= dt;
      if (this.pendingMatchSetPiece.timer <= 0) {
        const info = this.pendingMatchSetPiece.outInfo;
        this.pendingMatchSetPiece = null;
        this.match.startSetPiece(info, this);
      }
    }
    if (this.resetIn > 0) {
      this.resetIn -= dt;
      if (this.resetIn <= 0) this.resetRound();
    }
    if (this.practiceMode === 'match') this.updateScores();
    this.updateCamera(dt);
  }

  animate(timestamp) {
    if (this.menuOpen || !this.started) {
      this.lastFrame = timestamp; this.accumulator = 0;
      this.renderer.render(this.scene, this.camera);
      return;
    }
    if (!this.lastFrame) this.lastFrame = timestamp;
    const elapsed = Math.min((timestamp - this.lastFrame) / 1000, .25);
    this.lastFrame = timestamp;
    this.accumulator += elapsed;
    const fixedStep = 1 / 120;
    while (this.accumulator >= fixedStep) {
      this.step(fixedStep);
      this.accumulator -= fixedStep;
    }
    this.renderer.render(this.scene, this.camera);
  }

  snapshot() {
    return {
      started: this.started,
      menuOpen: this.menuOpen,
      menuPage: this.menuPage,
      placingBall: this.placingBall,
      setPieceAnchor: this.setPieceAnchor?.toArray() || null,
      freeKickAimOffset: this.freeKickAimOffset,
      freeKickStage: this.freeKickSequence?.phase || null,
      freeKickElapsed: this.freeKickSequence?.elapsed ?? null,
      receiveRunRemaining: this.receiveRun?.remaining || 0,
      lastReceiveRun: this.lastReceiveRun,
      wallVisible: this.wall.visible,
      wallPositions: this.wall.members.map(member => member.position.toArray()),
      wallHits: this.wall.hits,
      receiverLineVisible: this.passGuide.visible,
      intendedReceiver: this.actors.indexOf(this.charging ? this.chargeReceiver : this.pendingAction?.targetActor || this.passReceiver),
      receiverPosition: (this.charging ? this.chargeReceiver : this.pendingAction?.targetActor || this.passReceiver)?.position.toArray() || null,
      lastPassReceiver: this.lastPassReceiver,
      bufferedPass: this.bufferedPass?.kind || null,
      bufferedTarget: this.actors.indexOf(this.bufferedOutlet()),
      bufferedDirection: this.bufferedPass?.direction.toArray() || null,
      firstTouchCount: this.firstTouchCount,
      lastFirstTouch: this.lastFirstTouch,
      passTarget: this.passTarget?.toArray() || this.pendingAction?.target?.toArray() || null,
      lastShotOptions: this.lastShotOptions,
      keeper: { position: this.match.awayKeeper.player.position.toArray(), diveTime: this.match.awayKeeper.diveTime,
        phase: this.match.awayKeeper.divePhase, angle: this.match.awayKeeper.pose.angle,
        hipHeight: this.match.awayKeeper.pose.hipHeight, reach: this.match.awayKeeper.pose.reach,
        bodyRoll: this.match.awayKeeper.player.bodyPivot.rotation.z,
        modelReady: this.match.awayKeeper.player.modelReady,
        fallbackVisible: this.match.awayKeeper.player.fallback.visible,
        fallbackLowestY: this.match.awayKeeper.player.fallback.visible
          ? new THREE.Box3().setFromObject(this.match.awayKeeper.player.fallback).min.y : null,
        saves: this.match.awayKeeper.saves, visible: this.match.awayKeeper.player.group.visible,
        contact: this.match.awayKeeper.lastContact?.position.toArray() || null,
        screen: this.match.awayKeeper.player.position.clone().setY(.9).project(this.camera).toArray() },
      match: { active: this.match.active, score: [...this.match.score], clock: this.match.clock,
        setPiece: this.match.setPiece ? { type: this.match.setPiece.type, team: this.match.setPiece.team } : null,
        owner: this.match.owner ? this.match.teamOf(this.match.owner) : null,
        ownerIndex: this.match.owner ? this.match.teammates(this.match.owner).indexOf(this.match.owner) : -1,
        ownerPosition: this.match.owner?.position.toArray() || null, ownerSpeed: this.match.owner?.speed || 0,
        aiPending: this.match.pending?.type || null,
        aiPendingTarget: this.match.pending?.target?.toArray() || null,
        challenge: this.match.challenge ? { team: this.match.teamOf(this.match.challenge.actor),
          index: this.match.teammates(this.match.challenge.actor).indexOf(this.match.challenge.actor),
          delay: this.match.challenge.delay, manual: this.match.challenge.manual } : null,
        lastTackle: this.match.lastTackle,
        lastReceiverTeam: this.match.lastReceiver ? this.match.teamOf(this.match.lastReceiver) : null,
        lastReceiverIndex: this.match.lastReceiver ? this.match.teammates(this.match.lastReceiver).indexOf(this.match.lastReceiver) : -1,
        stats: { ...this.match.stats }, own: this.match.ours.map(actor => actor.position.toArray()),
        opponents: this.match.theirs.map(actor => actor.position.toArray()),
        opponentStyles: this.match.theirs.map(actor => actor.teamStyle),
        homeKeeper: this.match.homeKeeper.player.position.toArray(),
        homeKeeperPhase: this.match.homeKeeper.divePhase, homeKeeperRoll: this.match.homeKeeper.player.bodyPivot.rotation.z },
      practiceMode: this.practiceMode,
      practicePhase: this.practicePhase,
      activeActor: this.actors.indexOf(this.player),
      runner: this.runner.position.toArray(),
      runnerKickTime: this.runner.kickTime,
      support: this.support.position.toArray(),
      autoHeaderDelay: this.autoHeader?.delay ?? null,
      blitzEnabled: this.blitzEnabled,
      camera: this.cameraMode,
      activeCamera: this.activeCamera,
      freeKickViewTime: this.freeKickViewTime,
      cameraTrack: this.cameraTrack,
      cameraPosition: this.camera.position.toArray(),
      cameraLook: this.cameraLook.toArray(),
      cameraFov: this.camera.fov,
      povYaw: this.povYaw,
      povPitch: this.povPitch,
      povControlYaw: this.povControlYaw,
      povWatchRemaining: this.povWatchRemaining,
      pointerLocked: document.pointerLockElement === this.renderer.domElement,
      ballScreen: this.ball.position.clone().project(this.camera).toArray(),
      goalScreen: new THREE.Vector3(0, 1.18, shotAim(this.player.position, this.player.direction, this.goalEnd()).goalZ).project(this.camera).toArray(),
      playerModelReady: this.player.modelReady,
      playerPov: this.player.isPov,
      playerScreen: this.player.position.clone().setY(1).project(this.camera).toArray(),
      wallScreens: this.wall.members.map(member => member.position.clone().setY(1).project(this.camera).toArray()),
      playerAction: this.player.currentAction,
      playerShielding: this.player.shielding,
      playerShieldPressure: this.player.shieldPressure,
      playerTackleTime: this.player.tackleTime,
      playerKickTime: this.player.kickTime,
      playerStopTime: this.player.stopTime,
      playerDummyTime: this.player.dummyTime,
      lastReception: this.lastReception,
      skill: this.activeSkill?.type || null,
      skillProgress: this.activeSkill ? this.activeSkill.elapsed / this.activeSkill.duration : 0,
      lastSkill: this.lastSkill,
      trainingDummy: this.trainingDummy.group.visible,
      trainingDummyPosition: this.trainingDummy.group.position.toArray(),
      playerSpeed: this.player.speed,
      playerTurnBlend: this.player.turnBlend,
      playerTurnSide: this.player.turnSide,
      playerChargePose: this.player.chargePose?.style || null,
      playerLocked: Boolean(this.pendingAction) || this.player.kickTime > 0 ||
        Boolean(this.setPieceAnchor && this.practicePhase === 'ready' && this.player === this.primaryPlayer) ||
        Boolean(this.practiceMode === 'match' && this.match.setPiece),
      charging: this.charging,
      chargeKind: this.chargeKind,
      chargeKey: this.chargeKey,
      shotType: this.shotType,
      pendingAction: this.pendingAction?.type || null,
      pendingDelay: this.pendingAction?.delay ?? null,
      pendingPower: this.pendingAction?.power ?? null,
      pendingDirection: this.pendingAction?.direction.toArray() || null,
      pendingTarget: this.pendingAction?.target?.toArray() || null,
      cornerPost: this.pendingAction?.post || null,
      charge: this.charge,
      lastAutoFired: this.lastAutoFired,
      lastAction: this.lastAction,
      lastKickDirection: this.lastKickDirection.toArray(),
      shots: this.shots,
      goals: this.goals,
      shotPeak: this.shotPeak,
      player: this.player.position.toArray(),
      playerDirection: this.player.direction.toArray(),
      ball: this.ball.position.toArray(),
      ballVelocity: this.ball.velocity.toArray(),
      ballControlled: this.ball.wasControlled,
      netHits: this.ball.netHits,
      netDisplacement: this.stadium.netDisplacement(),
      boardHits: this.ball.boardHits,
      stadiumHits: this.ball.stadiumHits,
      frameHits: this.ball.frameHits,
      assistedGoal: this.ball.assistedGoal,
      assistedTargetX: this.ball.assistedTargetX,
      spin: this.ball.spin,
      strikeFoot: this.ball.strikeFoot,
      flightType: this.ball.flightType,
      recentBounce: this.ball.recentBounce,
    };
  }
}