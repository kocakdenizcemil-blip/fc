import { test, expect } from '@playwright/test';

// Drive the actual input/animation/physics loop with a controllable frame clock.
// A separate test uses the ordinary live browser clock.
async function installFrameClock(page) {
  await page.addInitScript(() => {
    let nextId=0, now=1000, initialized=false;
    const pending=new Map();
    window.requestAnimationFrame=callback=>{pending.set(++nextId,callback);return nextId;};
    window.cancelAnimationFrame=id=>pending.delete(id);
    const render=()=>{const callbacks=[...pending.values()];pending.clear();callbacks.forEach(callback=>callback(now));};
    window.__sahaTestAdvance=milliseconds=>{
      if(!initialized){render();initialized=true;}
      while(milliseconds>0){const interval=Math.min(milliseconds,200);now+=interval;render();milliseconds-=interval;}
    };
  });
}
async function waitForGame(page, controlled=true) {
  await page.emulateMedia({reducedMotion:'reduce'});
  if(controlled) await installFrameClock(page);
  await page.goto('/');
  await page.waitForFunction(()=>Boolean(window.__SAHA_DEV__?.snapshot().playerModelReady),null,{timeout:45000,polling:100});
  if(controlled) await advance(page,0);
}
const state=page=>page.evaluate(()=>window.__SAHA_DEV__.snapshot());
const advance=(page,ms)=>page.evaluate(ms=>window.__sahaTestAdvance(ms),ms);
const planar=v=>Math.hypot(v[0],v[2]);
// The fake frame clock can prevent Playwright's two-frame stability check from
// completing. Verify the control is visible, then send a real pointer click
// without that check; separate live-clock tests use ordinary clicks.
async function clickControlled(page,selector){
  const button=page.locator(selector);await expect(button).toBeVisible();await button.click({force:true});
}
async function start(page){await clickControlled(page,'#start-button');await advance(page,20);expect((await state(page)).menuOpen).toBe(false);}
async function menu(page){if(!(await state(page)).menuOpen) await page.keyboard.press('Escape');await expect(page.locator('#pause-menu')).toBeVisible();}
async function resume(page){await page.keyboard.press('Escape');await advance(page,20);}
async function reset(page){await menu(page);await clickControlled(page,'#reset-button');await advance(page,20);}
async function camera(page,mode){await menu(page);await clickControlled(page,`#camera-${mode}`);await resume(page);}
async function mode(page,name){
  await menu(page);
  if(name==='match') await clickControlled(page,'#practice-match');
  else {await clickControlled(page,'#menu-training');await clickControlled(page,`#practice-${name}`);}
  await advance(page,20);
}
async function hold(page,key,ms){await page.keyboard.down(key);await advance(page,ms);await page.keyboard.up(key);}

test('Esc menüsü oyun hızını durdurur; kamera, Blitz ve rehberler yalnız menüdedir',async({page})=>{
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await waitForGame(page);
  const before=await state(page);await advance(page,1200);
  expect((await state(page)).ball).toEqual(before.ball);
  await expect(page.locator('#pause-menu')).toBeVisible();
  await page.locator('#guide-toggle').click();
  await expect(page.locator('#guide-panel')).toBeVisible();
  await expect(page.locator('#guide-panel')).toContainText('Q + W');
  await page.locator('#guide-panel [data-menu-back]').click();
  await page.locator('#skills-toggle').click();
  await expect(page.locator('#skills-panel')).toBeVisible();
  await expect(page.locator('#skills-panel')).toContainText('Rainbow');
  await page.locator('#skills-close').click();
  await page.locator('#camera-behind').click();
  await page.locator('#blitz-button').click();
  expect((await state(page)).camera).toBe('behind');
  expect((await state(page)).blitzEnabled).toBe(false);
  await start(page);
  await expect(page.locator('#camera-button')).toBeHidden();
  await expect(page.locator('#blitz-button')).toBeHidden();
  await page.keyboard.press('KeyQ');await page.keyboard.press('KeyE');
  expect((await state(page)).camera).toBe('behind');
  await page.keyboard.down('ArrowUp');await advance(page,400);
  const moving=await state(page);expect(moving.player[2]).toBeLessThan(-35);
  await page.keyboard.press('Escape');
  const paused=await state(page);await advance(page,1500);
  expect((await state(page)).player).toEqual(paused.player);
  expect((await state(page)).ball).toEqual(paused.ball);
  await page.keyboard.up('ArrowUp');await resume(page);
  expect((await state(page)).menuOpen).toBe(false);
  expect(errors).toEqual([]);
});

test('yandan, arkadan ve faresiz POV kamera yönleri ve topu izleme',async({page})=>{
  await waitForGame(page);await start(page);
  await page.keyboard.down('ArrowRight');await advance(page,400);await page.keyboard.up('ArrowRight');
  expect((await state(page)).player[2]).toBeLessThan(-35.3);
  await reset(page);await camera(page,'behind');
  await page.keyboard.down('ArrowUp');await advance(page,400);await page.keyboard.up('ArrowUp');
  let s=await state(page);expect(s.player[2]).toBeLessThan(-35.3);expect(s.cameraPosition[1]).toBeGreaterThan(6.9);
  await reset(page);await camera(page,'pov');
  s=await state(page);
  for(const point of [s.ballScreen,s.goalScreen]){expect(Math.abs(point[0])).toBeLessThan(.97);expect(Math.abs(point[1])).toBeLessThan(.97);expect(point[2]).toBeLessThan(1);}
  expect(s.pointerLocked).toBe(false);expect(s.cameraPosition[1]).toBeLessThan(2);
  const yaw=s.povYaw;await page.mouse.move(300,300);await page.mouse.down();await page.mouse.move(480,300);await page.mouse.up();
  expect((await state(page)).povYaw).toBeCloseTo(yaw,7);
  const before=(await state(page)).povPitch;
  await hold(page,'KeyD',180);await advance(page,700);
  s=await state(page);expect(s.lastAction).toBe('shot');expect(s.cameraTrack).toBe('ball');
  expect(s.povPitch).toBeGreaterThan(before+.2);
});

test('D, S, W, A hazırlık ve temas boyunca yerinde; yalnız şut göstergesi var',async({page})=>{
  test.setTimeout(120000);await waitForGame(page);await start(page);
  for(const [key,kind] of [['KeyD','shot'],['KeyS','pass'],['KeyW','through'],['KeyA','cross']]){
    await reset(page);
    await page.keyboard.down('ArrowRight');await advance(page,250);
    const planted=await state(page);
    await page.keyboard.down(key);await advance(page,300);
    let s=await state(page);
    expect(s.charging,key).toBe(true);expect(s.chargeKind,key).toBe(kind);
    expect(s.player,key).toEqual(planted.player);expect(s.playerSpeed,key).toBe(0);
    expect(s.playerChargePose,key).toBe(kind);
    if(key==='KeyD')await expect(page.locator('#charge-panel')).toBeVisible();
    else {await expect(page.locator('#charge-panel')).toBeHidden();expect(s.receiverLineVisible).toBe(true);}
    await page.keyboard.up(key);await page.keyboard.up('ArrowRight');await page.keyboard.down('ArrowDown');
    await advance(page,100);s=await state(page);expect(s.player,key).toEqual(planted.player);
    expect(s.pendingDirection[0],key).toBeGreaterThan(.9);
    await advance(page,310);s=await state(page);
    expect(s.pendingAction,key).toBeNull();expect(s.player,key).toEqual(planted.player);expect(s.playerLocked,key).toBe(true);
    if(key!=='KeyD')expect(s.lastAction,key).toBe(kind);
    await page.keyboard.up('ArrowDown');await advance(page,300);
  }
  await reset(page);const planted=(await state(page)).player;const count=(await state(page)).shots;
  await page.keyboard.down('KeyD');await advance(page,1350);let s=await state(page);
  expect(s.lastAutoFired).toBe(true);expect(s.shots).toBe(count+1);expect(s.player).toEqual(planted);
  await page.keyboard.up('KeyD');await advance(page,500);expect((await state(page)).shots).toBe(count+1);
});

test('pas çizgisi alıcıya gider; basılı tutma hedefi değil hızı değiştirir',async({page})=>{
  await waitForGame(page);await start(page);
  const measure=async duration=>{
    await reset(page);await page.keyboard.down('KeyS');await advance(page,duration);
    const selected=await state(page);expect(selected.receiverLineVisible).toBe(true);
    expect(selected.intendedReceiver).toBe(1);await expect(page.locator('#charge-panel')).toBeHidden();
    await page.keyboard.up('KeyS');await advance(page,410);
    const kick=await state(page);expect(kick.lastAction).toBe('pass');expect(kick.lastPassReceiver).toBe(1);
    await advance(page,1800);const received=await state(page);
    expect(received.activeActor).toBe(1);expect(received.ballControlled).toBe(true);
    return {selected,kick,received};
  };
  const soft=await measure(140),strong=await measure(800);
  expect(strong.selected.intendedReceiver).toBe(soft.selected.intendedReceiver);
  expect(strong.kick.passTarget).toEqual(soft.kick.passTarget);
  const ratio=planar(strong.kick.ballVelocity)/planar(soft.kick.ballVelocity);
  expect(ratio).toBeGreaterThan(1.05);expect(ratio).toBeLessThan(1.22);
  await reset(page);await page.keyboard.down('KeyW');await advance(page,200);
  const aim=await state(page);await page.keyboard.up('KeyW');await advance(page,410);
  const through=await state(page);expect(through.lastAction).toBe('through');
  expect(through.passTarget[2]).toBeLessThan(aim.receiverPosition[2]-2.2);
  await advance(page,1800);expect((await state(page)).activeActor).toBe(1);
});

test('Q+D, D+Q, Q+W ve W+Q iki sırada çalışır; Q/E kamera değiştirmez',async({page})=>{
  await waitForGame(page);await start(page);
  for(const order of ['QD','DQ']){
    await reset(page);
    if(order==='QD'){await page.keyboard.down('KeyQ');await page.keyboard.down('KeyD');}
    else{await page.keyboard.down('KeyD');await advance(page,100);await page.keyboard.down('KeyQ');}
    await advance(page,300);await page.keyboard.up('KeyQ');await page.keyboard.up('KeyD');
    expect((await state(page)).pendingAction).toBe('chip');await advance(page,410);
    const s=await state(page);expect(s.lastAction).toBe('chip');expect(s.ballVelocity[1]).toBeGreaterThan(3);expect(s.camera).toBe('side');
  }
  for(const order of ['QW','WQ','W-release-Q']){
    await reset(page);
    if(order==='QW'){await page.keyboard.down('KeyQ');await page.keyboard.down('KeyW');}
    else{await page.keyboard.down('KeyW');await advance(page,100);if(order==='W-release-Q')await page.keyboard.up('KeyW');await page.keyboard.down('KeyQ');}
    await advance(page,140);if(order!=='W-release-Q')await page.keyboard.up('KeyW');await page.keyboard.up('KeyQ');
    expect((await state(page)).pendingAction).toBe('lob_through');await expect(page.locator('#charge-panel')).toBeHidden();
    // Passes now contact earlier than shots; sample soon after that contact.
    await advance(page,210);const s=await state(page);expect(s.lastAction).toBe('lob_through');expect(s.ballVelocity[1]).toBeGreaterThan(2);
  }
  await reset(page);await page.keyboard.press('KeyQ');await page.keyboard.down('KeyE');await page.keyboard.down('ArrowRight');await advance(page,500);
  const sprint=await state(page);expect(sprint.camera).toBe('side');expect(sprint.playerSpeed).toBeGreaterThan(6);
  await page.keyboard.up('KeyE');await page.keyboard.up('ArrowRight');
});

test('Blitz iki yöne gerçek yatay falso yapar; plase seçeneği Esc menüsündedir',async({page})=>{
  await waitForGame(page);await page.locator('#camera-behind').click();await start(page);
  // Fix the random variation to a high, legal corner: it clears the keeper,
  // allowing both mirrored flight paths to be observed before contact.
  await page.evaluate(()=>{Math.random=()=>.69;});
  for(const [key,side] of [['ArrowRight',1],['ArrowLeft',-1]]){
    await reset(page);await page.keyboard.down(key);await page.keyboard.down('KeyC');await page.keyboard.down('KeyD');
    await advance(page,720);await page.keyboard.up('KeyD');await page.keyboard.up('KeyC');await page.keyboard.up(key);
    expect((await state(page)).pendingAction).toBe('blitz');await advance(page,410);
    let s=await state(page);expect(s.lastAction).toBe('blitz');expect(s.spin*side).toBeGreaterThan(1.5);
    expect(s.lastShotOptions.targetX*side).toBeGreaterThan(2.7);expect(s.lastShotOptions.goalHeight).toBeGreaterThan(2);
    expect(s.ballVelocity[0]*side).toBeGreaterThan(3);
    let curved=false;
    for(let i=0;i<10;i++){await advance(page,100);s=await state(page);if(s.ball[2] < -49 && s.ballVelocity[0]*side<0){curved=true;break;}}
    expect(curved,`yatay falso ${side}`).toBe(true);
  }
  await reset(page);await menu(page);await page.locator('#blitz-button').click();await resume(page);
  await page.keyboard.down('KeyC');await hold(page,'KeyD',540);await page.keyboard.up('KeyC');
  expect((await state(page)).pendingAction).toBe('finesse');await advance(page,410);
  expect((await state(page)).lastAction).toBe('finesse');
});

test('sağ korner topu sabit, ters yöne bakan oyuncunun ortası içerideki takım arkadaşına',async({page})=>{
  await waitForGame(page);await start(page);await mode(page,'corner');
  const initial=await state(page);await advance(page,1200);expect((await state(page)).ball).toEqual(initial.ball);
  await page.keyboard.down('ArrowDown');await advance(page,180);await page.keyboard.up('ArrowDown');
  let s=await state(page);expect(s.ball).toEqual(initial.ball);expect(s.playerDirection[0]).toBeGreaterThan(.5);
  await page.keyboard.down('KeyA');await advance(page,200);s=await state(page);
  expect(s.receiverLineVisible).toBe(true);expect(s.intendedReceiver).toBe(1);
  expect(Math.abs(s.receiverPosition[0])).toBeLessThan(19);expect(s.receiverPosition[2]).toBeLessThan(-30.5);
  await expect(page.locator('#charge-panel')).toBeHidden();await page.keyboard.up('KeyA');await advance(page,410);
  s=await state(page);expect(s.lastAction).toBe('corner_cross');expect(s.ballVelocity[0]).toBeLessThan(-10);expect(s.lastPassReceiver).toBe(1);
  await advance(page,2500);expect((await state(page)).lastAction).toBe('header');
  await mode(page,'corner');s=await state(page);expect(s.ball[0]).toBeLessThan(-30);const left=s.ball;await advance(page,700);expect((await state(page)).ball).toEqual(left);
});

test('frikik topu yerleştirilir, baraj yeniden kurulur, top vuruşa kadar sabittir ve baraj sektirir',async({page})=>{
  await waitForGame(page);await start(page);await mode(page,'free-kick');
  let s=await state(page);expect(s.wallVisible).toBe(true);expect(s.wallPositions).toHaveLength(4);
  const ball=s.ball,oldWall=s.wallPositions,kicker=s.player;
  await page.keyboard.down('ArrowUp');await advance(page,500);await page.keyboard.up('ArrowUp');
  s=await state(page);expect(s.ball).toEqual(ball);
  expect(Math.hypot(s.player[0]-kicker[0],s.player[2]-kicker[2])).toBeGreaterThan(1);
  expect(s.freeKickStage).toBe('backing');
  await advance(page,600);const prepared=await state(page);expect(prepared.freeKickStage).toBe('ready');
  await page.keyboard.down('ArrowUp');await advance(page,300);await page.keyboard.up('ArrowUp');
  expect((await state(page)).player).toEqual(prepared.player);expect((await state(page)).ball).toEqual(ball);
  await reset(page);await page.evaluate(()=>{Math.random=()=>.5;});await hold(page,'KeyD',450);
  let beforeHit,afterHit;
  for(let i=0;i<55;i++){
    beforeHit=await state(page);await advance(page,50);afterHit=await state(page);
    if(afterHit.wallHits>0)break;
  }
  s=afterHit;expect(s.lastAction).toBe('free_curve');expect(s.wallHits).toBeGreaterThan(0);
  expect(Math.hypot(...s.ballVelocity.map((v,i)=>v-beforeHit.ballVelocity[i]))).toBeGreaterThan(2);
  await menu(page);await page.locator('#menu-training').click();await page.locator('#place-ball').click();await advance(page,20);
  expect((await state(page)).placingBall).toBe(true);await expect(page.locator('#placement-hint')).toBeVisible();
  await page.keyboard.down('ArrowUp');await advance(page,1000);await page.keyboard.up('ArrowUp');
  s=await state(page);expect(s.ball[2]).toBeLessThan(ball[2]-5);expect(s.wallPositions).not.toEqual(oldWall);
  await page.keyboard.press('Enter');const placed=await state(page);expect(placed.placingBall).toBe(false);
  await advance(page,1000);expect((await state(page)).ball).toEqual(placed.ball);
});

test('penaltı sabit durur; D+Q Panenka ve kalecinin yatış tepkisini başlatır',async({page})=>{
  await waitForGame(page);await start(page);await mode(page,'penalty');
  await page.evaluate(()=>{Math.random=()=>.5;});
  const placed=await state(page);await advance(page,900);expect((await state(page)).ball).toEqual(placed.ball);
  await page.keyboard.down('KeyD');await advance(page,100);await page.keyboard.down('KeyQ');await advance(page,350);
  await page.keyboard.up('KeyD');await page.keyboard.up('KeyQ');expect((await state(page)).pendingAction).toBe('panenka');
  await advance(page,410);let s=await state(page);expect(s.lastAction).toBe('panenka');expect(s.ballVelocity[1]).toBeGreaterThan(3);
  let dive=false;
  for(let i=0;i<10;i++){await advance(page,100);s=await state(page);dive ||= s.keeper.diveTime>0;}
  expect(dive).toBe(true);expect(s.keeper.saves>0 || s.goals>0 || s.frameHits>0 || Math.abs(s.ball[2])>50).toBe(true);
});

test('üst köşe Blitz kaleciyi geçebilir ve file belirgin sallanır',async({page})=>{
  await waitForGame(page);await page.locator('#camera-behind').click();await start(page);
  await page.evaluate(()=>{Math.random=()=>.69;});
  await page.keyboard.down('ArrowRight');await page.keyboard.down('KeyC');await page.keyboard.down('KeyD');await advance(page,720);
  await page.keyboard.up('KeyD');await page.keyboard.up('KeyC');await page.keyboard.up('ArrowRight');
  let maxWave=0,dive=false,s;
  for(let i=0;i<23;i++){await advance(page,100);s=await state(page);maxWave=Math.max(maxWave,s.netDisplacement);dive ||= s.keeper.diveTime>0;}
  expect(dive).toBe(true);expect(s.goals).toBe(1);expect(s.netHits).toBeGreaterThan(0);expect(maxWave).toBeGreaterThan(.3);
  expect(s.ball[2]).toBeLessThan(-52.5);expect(s.ball[2]).toBeGreaterThan(-54.85);
});

test('antrenman maçında iki takım, aktif destek, pas/şut ve oyun duraklatma',async({page})=>{
  test.setTimeout(120000);await waitForGame(page);await mode(page,'match');
  let s=await state(page);expect(s.match.active).toBe(true);expect(s.match.own).toHaveLength(6);expect(s.match.opponents).toHaveLength(6);
  expect(s.match.opponentStyles.every(style=>style==='opponent')).toBe(true);expect(s.match.homeKeeper[2]).toBeGreaterThan(50);expect(s.keeper.visible).toBe(true);
  const ownBefore=s.match.own,opponentsBefore=s.match.opponents;
  await page.keyboard.press('KeyZ');expect((await state(page)).activeActor).toBe(1);
  await advance(page,2500);s=await state(page);
  expect(s.match.stats.ownPasses).toBeGreaterThan(0);expect(s.match.own).not.toEqual(ownBefore);expect(s.match.opponents).not.toEqual(opponentsBefore);
  for(let i=0;i<5;i++){
    await advance(page,800);s=await state(page);
    if(s.match.ownerPosition)expect(Math.hypot(s.ball[0]-s.match.ownerPosition[0],s.ball[2]-s.match.ownerPosition[2])).toBeLessThan(2.05);
  }
  await menu(page);const paused=await state(page);await advance(page,1500);
  expect((await state(page)).match.clock).toBe(paused.match.clock);
  await page.locator('#reset-button').click();await advance(page,20);
  await page.keyboard.down('KeyQ');await hold(page,'KeyW',180);await page.keyboard.up('KeyQ');await advance(page,210);
  s=await state(page);expect(s.lastAction).toBe('lob_through');expect(s.ballVelocity[1]).toBeGreaterThan(2);
  await reset(page);await hold(page,'KeyD',180);await advance(page,410);
  s=await state(page);expect(['shot','trivela']).toContain(s.lastAction);expect(s.lastShotOptions.goalEnd).toBe(-1);
});

test('çalım, sahte şut ve havadan vole önceki özellikler olarak çalışır',async({page})=>{
  await waitForGame(page);await start(page);
  await page.keyboard.press('KeyI');await page.keyboard.down('ArrowRight');await page.keyboard.down('ArrowUp');await advance(page,220);
  expect((await state(page)).skill).toBe('step_over');await page.keyboard.up('ArrowRight');await page.keyboard.up('ArrowUp');await advance(page,900);
  await reset(page);await page.keyboard.press('KeyU');await page.keyboard.press('KeyU');await advance(page,350);
  let s=await state(page);expect(s.skill).toBe('rainbow');expect(s.ball[1]).toBeGreaterThan(.3);
  await reset(page);await page.keyboard.down('KeyD');await advance(page,100);await page.keyboard.press('KeyS');await page.keyboard.up('KeyD');
  expect((await state(page)).skill).toBe('fake_shot');await advance(page,800);
  await reset(page);await page.keyboard.press('KeyG');await advance(page,900);await page.keyboard.press('KeyD');
  expect((await state(page)).pendingAction).toBe('volley');await advance(page,180);expect((await state(page)).lastAction).toBe('volley');
});

test('gerçek zamanlı döngüde top sürme ve Esc duraklatma çalışır',async({page})=>{
  await waitForGame(page,false);await page.locator('#start-button').click();
  const before=await state(page);await page.keyboard.down('ArrowRight');
  // Software WebGL can take longer than a fixed sleep to render its first
  // gameplay frames. Wait for actual movement, but fail if the loop stalls.
  await page.waitForFunction(z=>window.__SAHA_DEV__.snapshot().player[2]<z-.3,before.player[2],{timeout:8000,polling:100});
  await page.keyboard.up('ArrowRight');
  const after=await state(page);expect(after.player[2]).toBeLessThan(before.player[2]-.3);
  expect(Math.hypot(after.ball[0]-after.player[0],after.ball[2]-after.player[2])).toBeLessThan(1.8);
  await page.keyboard.press('Escape');const paused=await state(page);await page.waitForTimeout(400);
  expect((await state(page)).player).toEqual(paused.player);
});

test('frikik otomatik arkadan çerçevelenir; kaleci gerçekten uçar, yere iner ve toparlanır',async({page})=>{
  test.setTimeout(120000);
  await waitForGame(page);await page.locator('#camera-pov').click();await start(page);await mode(page,'free-kick');
  let s=await state(page);
  expect(s.camera).toBe('pov');expect(s.activeCamera).toBe('free_kick');expect(s.playerPov).toBe(false);
  expect(s.cameraPosition[1]).toBeGreaterThan(2.5);expect(s.cameraPosition[1]).toBeLessThan(4);
  for(const pt of [s.playerScreen,s.ballScreen,s.goalScreen,...s.wallScreens]) {
    expect(Math.abs(pt[0])).toBeLessThan(.95);expect(Math.abs(pt[1])).toBeLessThan(.95);expect(pt[2]).toBeLessThan(1);
  }
  const setup=await page.screenshot();
  await page.evaluate(()=>{Math.random=()=>.5;});
  await page.keyboard.down('ArrowRight');await page.keyboard.down('KeyD');await advance(page,450);
  await page.keyboard.up('KeyD');await page.keyboard.up('ArrowRight');
  let sawFlight=false,sawGround=false,sawRecover=false,flightImage,groundImage,contact=false;
  for(let i=0;i<45;i++){
    await advance(page,100);s=await state(page);
    if(s.keeper.phase==='flight' && Math.abs(s.keeper.bodyRoll)>1){
      sawFlight=true;if(!flightImage)flightImage=await page.screenshot();
    }
    if(s.keeper.phase==='ground'){
      sawGround=true;expect(s.keeper.hipHeight).toBeLessThan(.5);expect(Math.abs(s.keeper.bodyRoll)).toBeGreaterThan(1.4);
      if(!groundImage)groundImage=await page.screenshot();
    }
    sawRecover ||= s.keeper.phase==='recover';contact ||= s.keeper.saves>0;
  }
  expect(sawFlight).toBe(true);expect(sawGround).toBe(true);expect(sawRecover).toBe(true);expect(contact).toBe(true);
  expect(flightImage.length).toBeGreaterThan(10000);expect(groundImage.equals(flightImage)).toBe(false);
  expect(setup.equals(flightImage)).toBe(false);
  await advance(page,400);s=await state(page);
  expect(s.activeCamera).toBe('pov');expect(s.playerPov).toBe(true);
});

test('sahipsiz pas sırasında koşular sürer; örnek maç ilerler ve rakip şut çeker',async({page})=>{
  test.setTimeout(120000);await waitForGame(page);
  await page.evaluate(()=>{let seed=771;Math.random=()=>((seed=Math.imul(1664525,seed)+1013904223|0)>>>0)/4294967296;});
  await mode(page,'match');
  await page.keyboard.down('ArrowRight');await hold(page,'KeyS',100);await page.keyboard.up('ArrowRight');
  await advance(page,220);
  let s=await state(page);
  expect(s.lastAction).toBe('pass');expect(s.match.owner).toBeNull();expect(s.flightType).toBe('pass');
  const positions=s.match.own;
  await advance(page,250);s=await state(page);
  expect(s.match.own.some((pos,i)=>Math.hypot(pos[0]-positions[i][0],pos[2]-positions[i][2])>.25)).toBe(true);
  let furthest=0;
  for(let i=0;i<18;i++){
    await advance(page,1000);s=await state(page);furthest=Math.max(furthest,Math.abs(s.ball[2]));
    if(s.match.ownerPosition)expect(Math.hypot(s.ball[0]-s.match.ownerPosition[0],s.ball[2]-s.match.ownerPosition[2])).toBeLessThan(2.05);
  }
  // The controlled player now takes over immediately; AI-pass behaviour is
  // checked separately after deliberately switching away from the carrier.
  expect(s.match.stats.aiShots-s.match.stats.ownShots).toBeGreaterThan(0);
  expect(furthest).toBeGreaterThan(30);
});

test('model indirilemediğinde de yedek kaleci görünür biçimde uçar ve zemine iner',async({page})=>{
  test.setTimeout(120000);await installFrameClock(page);
  await page.route('**/assets/grf_player.glb',route=>route.abort());
  await page.goto('/');await page.waitForFunction(()=>Boolean(window.__SAHA_DEV__?.snapshot()),null,{timeout:45000});
  await advance(page,0);await start(page);await mode(page,'free-kick');
  await page.evaluate(()=>{Math.random=()=>.5;});
  await page.keyboard.down('ArrowRight');await page.keyboard.down('KeyD');await advance(page,450);
  await page.keyboard.up('KeyD');await page.keyboard.up('ArrowRight');
  let flight=false,ground=false,s;
  for(let i=0;i<27;i++){
    await advance(page,100);s=await state(page);
    if(s.keeper.phase==='flight'&&Math.abs(s.keeper.bodyRoll)>1)flight=true;
    if(s.keeper.phase==='ground'){
      ground=true;expect(s.keeper.modelReady).toBe(false);expect(s.keeper.fallbackVisible).toBe(true);
      expect(s.keeper.fallbackLowestY).toBeGreaterThan(-.03);expect(s.keeper.fallbackLowestY).toBeLessThan(.2);
    }
  }
  expect(flight).toBe(true);expect(ground).toBe(true);
});

test('maçta kullanıcı top kazanır; öteki kaleci de şuta uçar ve yere iner',async({page})=>{
  test.setTimeout(120000);await waitForGame(page);
  const reseed=()=>page.evaluate(()=>{let seed=771;Math.random=()=>((seed=Math.imul(1664525,seed)+1013904223|0)>>>0)/4294967296;});
  await reseed();await mode(page,'match');
  let s;
  for(let i=0;i<50;i++) {await advance(page,50);s=await state(page);if(s.match.owner==='opponent')break;}
  expect(s.match.owner).toBe('opponent');
  await page.keyboard.down('ArrowRight');await advance(page,120);await page.keyboard.up('ArrowRight');
  const before=await state(page);await page.keyboard.press('KeyS');s=await state(page);
  expect(s.match.owner).toBe('opponent');expect(s.match.challenge?.manual).toBe(true);
  await advance(page,200);s=await state(page);
  expect(s.match.owner).toBe('own');expect(s.match.stats.tackles).toBe(before.match.stats.tackles+1);
  expect(s.match.lastTackle.success).toBe(true);
  expect(Math.hypot(s.ball[0]-s.player[0],s.ball[2]-s.player[2])).toBeLessThan(1.2);

  // Leave the controlled player idle for one deterministic opponent attack;
  // this exercises the other goal and its rendered keeper, not a mock object.
  await reseed();await mode(page,'match');
  let flight=false,ground=false,maxRoll=0;
  for(let i=0;i<30;i++){
    await advance(page,500);s=await state(page);
    flight ||= s.match.homeKeeperPhase==='flight';ground ||= s.match.homeKeeperPhase==='ground';
    maxRoll=Math.max(maxRoll,Math.abs(s.match.homeKeeperRoll));
    if(s.match.ownerPosition)expect(Math.hypot(s.ball[0]-s.match.ownerPosition[0],s.ball[2]-s.match.ownerPosition[2])).toBeLessThan(2.05);
  }
  expect(s.match.stats.aiShots-s.match.stats.ownShots).toBeGreaterThan(0);
  expect(flight).toBe(true);expect(ground).toBe(true);expect(maxRoll).toBeGreaterThan(1.4);
});

test('aktif paslı hücumda takım ceza sahasında şuta döner',async({page})=>{
  test.setTimeout(120000);await waitForGame(page);
  await page.evaluate(()=>{let seed=771;Math.random=()=>((seed=Math.imul(1664525,seed)+1013904223|0)>>>0)/4294967296;});
  await mode(page,'match');
  const distance=(a,b)=>Math.hypot(a[0]-b[0],a[2]-b[2]);
  let held=new Set(),passes=0,lastAction=-10,furthest=0,s;
  async function useKeys(wanted){
    const next=new Set(wanted);
    for(const key of held)if(!next.has(key)){await page.keyboard.up(key);held.delete(key);}
    for(const key of next)if(!held.has(key)){await page.keyboard.down(key);held.add(key);}
  }
  for(let i=0;i<70;i++){
    s=await state(page);const m=s.match,t=m.clock;furthest=Math.max(furthest,-s.ball[2]);
    if(m.ownerPosition)expect(distance(s.ball,m.ownerPosition)).toBeLessThan(2.05);
    if(m.stats.ownShots>0)break;
    const ownControl=m.owner==='own'&&m.ownerIndex===s.activeActor;
    if(ownControl&&distance(s.player,s.ball)<1.65){
      // Reception now correctly gives the user control immediately. To test
      // the teammate AI's box decision, deliberately leave its carrier with Z.
      if(s.ball[2]<-30&&!s.pendingAction&&!s.playerKickTime&&!s.charging){
        await useKeys([]);await page.keyboard.press('KeyZ');await advance(page,200);continue;
      }
      const close=Math.min(...m.opponents.map(pos=>distance(pos,s.player)));
      if(!s.pendingAction&&!s.playerKickTime&&!s.charging&&t-lastAction>2&&(close<4||t<.5)&&s.ball[2]>-28){
        await useKeys(['ArrowRight']);await page.keyboard.down('KeyW');await advance(page,200);
        await page.keyboard.up('KeyW');lastAction=t;passes++;await useKeys([]);await advance(page,400);continue;
      }
      const keys=['ArrowRight','KeyE'];
      if(s.player[0]>8)keys.push('ArrowUp');else if(s.player[0]<-8)keys.push('ArrowDown');
      await useKeys(keys);
    }else if(m.owner==='own')await useKeys([]);
    else {
      const target=m.owner==='opponent'?m.ownerPosition:s.ball;
      const dx=target[0]-s.player[0],dz=target[2]-s.player[2],d=Math.hypot(dx,dz),keys=[];
      if(dx>1)keys.push('ArrowDown');else if(dx< -1)keys.push('ArrowUp');
      if(dz>1)keys.push('ArrowLeft');else if(dz< -1)keys.push('ArrowRight');
      if(d>4)keys.push('KeyE');await useKeys(keys);
    }
    await advance(page,200);
  }
  await useKeys([]);s=await state(page);
  expect(passes).toBeGreaterThanOrEqual(2);expect(furthest).toBeGreaterThan(30);
  expect(s.match.stats.ownShots).toBeGreaterThan(0);
});

test('dar ekranda ve kenar konumlarında frikik düzeni görünür ve oynanır',async({page})=>{
  test.setTimeout(120000);await page.setViewportSize({width:450,height:900});await waitForGame(page);await start(page);
  await menu(page);await page.locator('#menu-training').click();await page.locator('#place-ball').click();await advance(page,20);
  async function check(){
    await advance(page,350);const s=await state(page);expect(s.activeCamera).toBe('free_kick');
    for(const point of [s.playerScreen,s.ballScreen,s.goalScreen,...s.wallScreens]){
      expect(Math.abs(point[0])).toBeLessThan(.96);expect(Math.abs(point[1])).toBeLessThan(.96);expect(point[2]).toBeLessThan(1);
    }
    return s;
  }
  await check();await hold(page,'ArrowRight',6000);const right=await check();
  expect(right.ball[0]).toBeGreaterThan(18);
  await hold(page,'ArrowLeft',12000);const left=await check();expect(left.ball[0]).toBeLessThan(-18);
  await page.keyboard.press('Enter');const placed=await state(page);expect(placed.placingBall).toBe(false);
  await advance(page,600);expect((await state(page)).ball).toEqual(placed.ball);
  await hold(page,'KeyD',450);await advance(page,1500);expect((await state(page)).shots).toBe(1);
});

// Exercise complete releases, actual ball flight and physical reception, not
// just selection state. No game objects are moved or possession injected.
async function playDirectedPass(page, arrow, {forward=true, limit=1400, key='KeyS'}={}) {
  const kind=key==='KeyW'?'through':'pass';
  await page.keyboard.down(arrow);await page.keyboard.down(key);
  let s=await state(page);
  expect(s.charging,'yeni kontrol edilen oyuncu hemen pas hazırlayabilmeli').toBe(true);
  await advance(page,100);const aim=await state(page);
  expect(aim.receiverLineVisible).toBe(true);expect(aim.intendedReceiver).toBeGreaterThanOrEqual(0);
  expect(aim.intendedReceiver).not.toBe(aim.activeActor);
  expect((aim.receiverPosition[2]-aim.player[2])*(forward?-1:1)).toBeGreaterThan(0);
  await page.keyboard.up(key);await page.keyboard.up(arrow);
  expect((await state(page)).pendingAction).toBe(kind);
  await advance(page,140);expect((await state(page)).pendingAction).toBe(kind);
  await advance(page,80);s=await state(page);
  expect(s.pendingAction).toBeNull();expect(s.lastAction).toBe(kind);
  expect(s.lastPassReceiver).toBe(aim.intendedReceiver);expect(s.ballControlled).toBe(false);
  if(kind==='through'&&!forward)expect(s.ballVelocity[2]).toBeGreaterThan(0);
  let elapsed=220;
  while(elapsed<limit&&!(s.ballControlled&&s.activeActor===aim.intendedReceiver)){
    await advance(page,25);elapsed+=25;s=await state(page);
    if(s.match.active&&s.match.owner==='opponent')break;
  }
  expect(s.ballControlled,'top alıcıya fiziksel olarak ulaşmalı').toBe(true);
  expect(s.activeActor,'kontrol, alım gerçekleştiği anda alıcıda olmalı').toBe(aim.intendedReceiver);
  expect(Math.hypot(s.ball[0]-s.player[0],s.ball[2]-s.player[2])).toBeLessThan(.95);
  if(s.match.active){expect(s.match.owner).toBe('own');expect(s.match.ownerIndex).toBe(aim.intendedReceiver);}
  return {aim,elapsed};
}

test('klavyeyle art arda ileri pas: top alınır alınmaz kontrol geçer; bilinçli geri pas da olur',async({page})=>{
  test.setTimeout(150000);await waitForGame(page);await start(page);
  const free1=await playDirectedPass(page,'ArrowRight');
  const free2=await playDirectedPass(page,'ArrowRight');
  expect(free2.aim.activeActor).toBe(free1.aim.intendedReceiver);
  const backward=await playDirectedPass(page,'ArrowLeft',{forward:false,limit:2200});
  expect(backward.aim.activeActor).toBe(free2.aim.intendedReceiver);

  await mode(page,'match');
  const match1=await playDirectedPass(page,'ArrowRight');
  const match2=await playDirectedPass(page,'ArrowRight');
  expect(match2.aim.activeActor).toBe(match1.aim.intendedReceiver);
});

test('uygun yönde alıcı yoksa geridekine pas atılmaz; ok değiştikçe çizgi yeniden seçilir',async({page})=>{
  test.setTimeout(90000);await waitForGame(page);await start(page);
  await page.keyboard.down('ArrowLeft');await page.keyboard.down('KeyS');await advance(page,100);
  let s=await state(page);expect(s.intendedReceiver).toBe(-1);expect(s.receiverLineVisible).toBe(false);
  await page.keyboard.up('KeyS');await page.keyboard.up('ArrowLeft');await advance(page,250);
  s=await state(page);expect(s.pendingAction).toBeNull();expect(s.lastAction).toBeNull();
  await expect(page.locator('#toast')).toContainText('BU YÖNDE TAKIM ARKADAŞI YOK');

  await reset(page);await page.keyboard.down('ArrowRight');await page.keyboard.down('KeyS');await advance(page,100);
  expect((await state(page)).intendedReceiver).toBe(1);
  await page.keyboard.down('ArrowUp');expect((await state(page)).intendedReceiver).toBe(2);
  await page.keyboard.up('ArrowUp');expect((await state(page)).intendedReceiver).toBe(1);
  await page.keyboard.up('KeyS');await page.keyboard.up('ArrowRight');await advance(page,220);
  expect((await state(page)).lastPassReceiver).toBe(1);
});

test('çok yakın yer pası, geri pas ve geri ara pas doğru yöne gider',async({page})=>{
  test.setTimeout(120000);await waitForGame(page);await start(page);
  // Walk near the first teammate with actual arrow keys; no state injection.
  async function approach(){
    await page.keyboard.down('ArrowDown');await advance(page,450);await page.keyboard.up('ArrowDown');await advance(page,200);
    await page.keyboard.down('ArrowRight');let s;
    for(let i=0;i<30;i++){await advance(page,100);s=await state(page);if(s.player[2]<s.runner[2]+2.5)break;}
    await page.keyboard.up('ArrowRight');await advance(page,100);s=await state(page);
    expect(Math.hypot(s.player[0]-s.runner[0],s.player[2]-s.runner[2])).toBeLessThan(2.6);
  }
  await approach();
  const first=await playDirectedPass(page,'ArrowRight',{limit:600});
  const returned=await playDirectedPass(page,'ArrowLeft',{forward:false,limit:600});
  expect(first.aim.intendedReceiver).toBe(1);expect(returned.aim.intendedReceiver).toBe(0);
  // A backwards W used to lead the target towards the opposite goal instead,
  // so the actual ball left in the wrong direction from a close position.
  await reset(page);await approach();await playDirectedPass(page,'ArrowRight',{limit:600});
  const through=await playDirectedPass(page,'ArrowLeft',{forward:false,limit:600,key:'KeyW'});
  expect(through.aim.intendedReceiver).toBe(0);
});

test('rakip pas çizgisine girip topu alabilir; kontrol yanlışlıkla hedefe geçmez',async({page})=>{
  test.setTimeout(90000);await waitForGame(page);
  await page.evaluate(()=>{let seed=771;Math.random=()=>((seed=Math.imul(1664525,seed)+1013904223|0)>>>0)/4294967296;});
  await mode(page,'match');await advance(page,1150);
  await page.keyboard.down('ArrowRight');await page.keyboard.down('ArrowDown');await page.keyboard.down('KeyS');await advance(page,100);
  const aim=await state(page);expect(aim.intendedReceiver).toBe(1);
  await page.keyboard.up('KeyS');await page.keyboard.up('ArrowRight');await page.keyboard.up('ArrowDown');
  // A pre-pressed next pass must be discarded if the opponent intercepts.
  await page.keyboard.down('ArrowRight');await page.keyboard.press('KeyS');await page.keyboard.up('ArrowRight');
  expect((await state(page)).bufferedPass).toBe('pass');
  await advance(page,200);let s=await state(page);
  expect(s.lastAction).toBe('pass');expect(s.match.owner).toBeNull();expect(s.ballControlled).toBe(false);
  for(let t=0;t<500&&s.match.owner===null;t+=25){await advance(page,25);s=await state(page);}
  expect(s.match.owner).toBe('opponent');expect(s.activeActor).not.toBe(aim.intendedReceiver);
  expect(s.bufferedPass).toBeNull();expect(s.pendingAction).toBeNull();expect(s.firstTouchCount).toBe(0);
  expect(Math.hypot(s.ball[0]-s.match.ownerPosition[0],s.ball[2]-s.match.ownerPosition[2])).toBeLessThan(.95);
});

test('gerçek zamanlı maçta pas alındıktan hemen sonra yeni pas hazırlanır',async({page})=>{
  test.setTimeout(90000);await waitForGame(page,false);await page.locator('#practice-match').click();
  await page.keyboard.down('ArrowRight');await page.keyboard.down('KeyS');await page.waitForTimeout(100);
  const aim=await state(page);expect(aim.charging).toBe(true);expect(aim.intendedReceiver).toBeGreaterThanOrEqual(0);
  await page.keyboard.up('KeyS');await page.keyboard.up('ArrowRight');
  await page.waitForFunction(target=>{
    const s=window.__SAHA_DEV__.snapshot();return s.lastPassReceiver===target&&!s.pendingAction&&!s.ballControlled;
  },aim.intendedReceiver,{timeout:12000,polling:50});
  await page.waitForFunction(target=>{
    const s=window.__SAHA_DEV__.snapshot();return s.match.owner==='own'&&s.match.ownerIndex===target&&s.activeActor===target&&s.ballControlled;
  },aim.intendedReceiver,{timeout:12000,polling:50});
  const received=await state(page);
  expect(received.match.clock-aim.match.clock).toBeLessThan(1.5);
  await page.keyboard.down('ArrowRight');await page.keyboard.down('KeyS');
  const next=await state(page);expect(next.charging).toBe(true);expect(next.intendedReceiver).toBeGreaterThanOrEqual(0);
  await page.keyboard.up('KeyS');await page.keyboard.up('ArrowRight');
});


// Each event is recorded at the actual contact, before the next physics step.
// Browser input and the free ball are real; the snapshot only observes them.
function expectPhysicalFirstTouch(touch) {
  expect(touch).not.toBeNull();
  expect(touch.incomingControlled,'top temastan önce tutulmamış olmalı').toBe(false);
  expect(touch.afterContact,'top pasöre ışınlanmamalı').toEqual(touch.contact);
  expect(Math.hypot(touch.contact[0]-touch.actorPosition[0],touch.contact[2]-touch.actorPosition[2])).toBeLessThan(.85);
  expect(touch.contact[1]).toBeLessThan(.72);
  expect(planar(touch.incoming)).toBeGreaterThan(.4);
  expect(planar(touch.outgoing)).toBeGreaterThan(5);
  expect(touch.stopTime).toBe(0);
  expect(touch.kickTime).toBeGreaterThan(0);
}

async function waitFirstTouch(page,count=1,limit=2200) {
  let s=await state(page),sawFlight=!s.ballControlled,hadTrap=false;
  for(let t=0;t<limit&&s.firstTouchCount<count;t+=50){
    await advance(page,50);s=await state(page);
    if(!s.ballControlled&&s.flightType)sawFlight=true;
    if(sawFlight&&s.ballControlled&&s.firstTouchCount<count)hadTrap=true;
    if(s.match.active&&s.match.owner==='opponent')break;
  }
  expect(sawFlight,'ilk pasın topu gerçekten yolda olmalı').toBe(true);
  expect(hadTrap,'pas verilmeden önce top durdurulmamalı').toBe(false);
  expect(s.firstTouchCount).toBe(count);
  expectPhysicalFirstTouch(s.lastFirstTouch);
  return s;
}

async function initialPass(page,{loft=false}={}) {
  await page.keyboard.down('ArrowRight');
  if(loft)await page.keyboard.down('KeyQ');
  await page.keyboard.down('KeyS');await advance(page,100);
  const first=(await state(page)).intendedReceiver;
  await page.keyboard.up('KeyS');if(loft)await page.keyboard.up('KeyQ');
  await page.keyboard.up('ArrowRight');
  expect(first).toBeGreaterThanOrEqual(0);
  return first;
}

async function queueKey(page,arrow,key='KeyS') {
  await page.keyboard.down(arrow);await page.keyboard.press(key);await page.keyboard.up(arrow);
}

test('tek pas top ayakta durmadan yön değiştirir: antrenman ve maç',async({page})=>{
  test.setTimeout(150000);await waitForGame(page);await start(page);
  for(const practice of ['free','match']){
    if(practice==='match')await mode(page,'match');
    const first=await initialPass(page);
    // The next input is allowed even before the first kick's wind-up ends.
    await queueKey(page,'ArrowRight');let s=await state(page);
    expect(s.bufferedPass).toBe('pass');expect(s.bufferedTarget).toBeGreaterThanOrEqual(0);
    expect(s.pendingAction).toBe('pass');
    s=await waitFirstTouch(page);const touch=s.lastFirstTouch;
    expect(touch.source).toBe('user');expect(touch.actor).toBe(first);
    expect(touch.target).not.toBe(first);expect(touch.outgoing[2]).toBeLessThan(-1);
    expect(s.activeActor,'kontrol temas anında alıcıya geçer').toBe(first);
    expect(s.ballControlled).toBe(false);expect(s.pendingAction).toBeNull();expect(s.charging).toBe(false);
    expect(s.playerAction).toBe('pass');expect(s.playerStopTime).toBe(0);
    await expect(page.locator('#toast')).toContainText('TEK PAS');
    // The redirected ball also travels to and is actually controlled by the
    // next teammate, rather than merely setting the intended-target flag.
    for(let t=0;t<1800&&!(s.ballControlled&&s.activeActor===touch.target);t+=50){await advance(page,50);s=await state(page);}
    expect(s.activeActor).toBe(touch.target);expect(s.ballControlled).toBe(true);
    if(practice==='match'){expect(s.match.owner).toBe('own');expect(s.match.ownerIndex).toBe(touch.target);}
  }
});

test('üç oyuncu ardışık tek dokunuşla oynar ve geri yön doğru uygulanır',async({page})=>{
  test.setTimeout(150000);await waitForGame(page);await start(page);
  for(const practice of ['free','match']){
    if(practice==='match')await mode(page,'match');
    const first=await initialPass(page);await queueKey(page,'ArrowRight');
    let s=await waitFirstTouch(page),second=s.lastFirstTouch.target;
    expect(s.lastFirstTouch.actor).toBe(first);
    // Queue a deliberately backward third pass while the second is in flight.
    await queueKey(page,'ArrowLeft','KeyW');expect((await state(page)).bufferedPass).toBe('through');
    s=await waitFirstTouch(page,2);const touch=s.lastFirstTouch;
    expect(touch.actor).toBe(second);expect(touch.kind).toBe('through');
    expect(touch.outgoing[2],'geri ara pas gerçekten geriye gitmeli').toBeGreaterThan(2);
    expect(s.activeActor).toBe(second);expect(s.ballControlled).toBe(false);
  }
});

test('tek pasta Q sırası, havadan geliş ve sabitlenen çapraz yön korunur',async({page})=>{
  test.setTimeout(180000);await waitForGame(page);await start(page);
  for(const order of ['Q-before-W','W-before-Q']){
    await reset(page);await initialPass(page);await page.keyboard.down('ArrowLeft');
    if(order==='Q-before-W')await page.keyboard.down('KeyQ');
    await page.keyboard.press('KeyW');
    if(order==='W-before-Q')await page.keyboard.press('KeyQ');else await page.keyboard.up('KeyQ');
    await page.keyboard.up('ArrowLeft');let s=await state(page);
    expect(s.pendingAction,'Q ikinci pasa ait; ilk yer pasını değiştirmez').toBe('pass');
    expect(s.bufferedPass).toBe('lob_through');
    s=await waitFirstTouch(page);expect(s.lastFirstTouch.kind).toBe('lob_through');
    expect(s.lastFirstTouch.outgoing[1]).toBeGreaterThan(3);expect(s.lastFirstTouch.outgoing[2]).toBeGreaterThan(2);
  }
  for(const practice of ['free','match']){
    if(practice==='free')await reset(page);else await mode(page,'match');
    await initialPass(page,{loft:true});await queueKey(page,'ArrowLeft');
    const s=await waitFirstTouch(page);expect(s.lastFirstTouch.kind).toBe('pass');
    expect(s.lastFirstTouch.contact[1]).toBeGreaterThan(.3);
    expect(s.lastFirstTouch.outgoing[2]).toBeGreaterThan(2);
  }
  await mode(page,'free');await initialPass(page);
  await page.keyboard.down('ArrowLeft');await page.keyboard.down('ArrowUp');await page.keyboard.press('KeyS');
  const selected=(await state(page)).bufferedDirection;
  await page.keyboard.up('ArrowUp');await page.keyboard.up('ArrowLeft');
  expect((await state(page)).bufferedDirection).toEqual(selected);
  expect(selected[0]).toBeLessThan(-.6);expect(selected[2]).toBeGreaterThan(.6);
  const s=await waitFirstTouch(page);expect(s.lastFirstTouch.outgoing[2]).toBeGreaterThan(1);
});

test('tek pas tuşu basılı kalsa bile temasta bir kez uygulanır; yön yoksa top kontrol edilir',async({page})=>{
  test.setTimeout(150000);await waitForGame(page);await start(page);await mode(page,'match');
  await initialPass(page);await page.keyboard.down('ArrowRight');await page.keyboard.down('KeyW');
  await page.keyboard.up('ArrowRight');let s=await waitFirstTouch(page);
  expect(s.lastFirstTouch.kind).toBe('through');expect(s.charging).toBe(false);
  await page.keyboard.up('KeyW');s=await state(page);
  expect(s.pendingAction).toBeNull();expect(s.firstTouchCount).toBe(1);
  await advance(page,100);expect((await state(page)).firstTouchCount).toBe(1);

  await mode(page,'free');const first=await initialPass(page);await queueKey(page,'ArrowDown');
  expect((await state(page)).bufferedTarget).toBe(-1);
  for(let t=0;t<1600;t+=50){await advance(page,50);s=await state(page);if(s.ballControlled&&s.activeActor===first)break;}
  expect(s.activeActor).toBe(first);expect(s.ballControlled).toBe(true);expect(s.firstTouchCount).toBe(0);
  await expect(page.locator('#toast')).toContainText('BU YÖNDE TAKIM ARKADAŞI YOK');
  await reset(page);await initialPass(page);await queueKey(page,'ArrowRight');
  expect((await state(page)).bufferedPass).toBe('pass');await menu(page);
  expect((await state(page)).bufferedPass).toBeNull();
});

test('iki takımın yapay zekâsı uygun durumda serbest topa gerçek tek pas yapar',async({page})=>{
  test.setTimeout(180000);await waitForGame(page);await mode(page,'match');
  // Leave our controlled carrier with Z; normal user passes still transfer
  // control immediately and are never passed on without the user's command.
  for(let i=0;i<3;i++)await page.keyboard.press('KeyZ');
  expect((await state(page)).activeActor).toBe(3);
  let s;
  for(let t=0;t<2500;t+=50){await advance(page,50);s=await state(page);if(s.match.stats.ownAIFirstTouches>0)break;}
  expect(s.match.stats.ownPasses).toBeGreaterThanOrEqual(2);
  expect(s.match.stats.ownAIFirstTouches).toBe(1);
  expectPhysicalFirstTouch(s.lastFirstTouch);
  expect(s.lastFirstTouch.source).toBe('ai');expect(s.lastFirstTouch.team).toBe('own');
  expect(s.activeActor).toBe(s.lastFirstTouch.actor);expect(s.ballControlled).toBe(false);

  await mode(page,'match');await advance(page,4000);s=await state(page);
  expect(s.match.owner).toBe('opponent');expect(s.activeActor).toBe(0);
  // Control the nearby defender instead of letting AI steal the ball. This
  // leaves space for the opponent's wing-to-wing passing sequence to occur.
  for(let i=0;i<5;i++)await page.keyboard.press('KeyZ');
  expect((await state(page)).activeActor).toBe(5);
  for(let t=0;t<5000;t+=100){await advance(page,100);s=await state(page);if(s.match.stats.aiFirstTouches>s.match.stats.ownAIFirstTouches)break;}
  expect(s.match.stats.aiPasses-s.match.stats.ownPasses).toBeGreaterThanOrEqual(2);
  expect(s.match.stats.aiFirstTouches-s.match.stats.ownAIFirstTouches).toBeGreaterThan(0);
  expectPhysicalFirstTouch(s.lastFirstTouch);
  expect(s.lastFirstTouch.source).toBe('ai');expect(s.lastFirstTouch.team).toBe('opponent');
  expect(s.activeActor).toBe(5);expect(s.ballControlled).toBe(false);
});

test('gerçek zamanlı klavye ile önceden basılan ikinci S gerçek tek pas yapar',async({page})=>{
  test.setTimeout(90000);await waitForGame(page,false);await page.locator('#practice-match').click();
  await page.keyboard.down('ArrowRight');await page.keyboard.down('KeyS');await page.waitForTimeout(80);
  const first=(await state(page)).intendedReceiver;await page.keyboard.up('KeyS');await page.keyboard.up('ArrowRight');
  await page.keyboard.down('ArrowRight');await page.keyboard.press('KeyS');await page.keyboard.up('ArrowRight');
  await page.waitForFunction(()=>window.__SAHA_DEV__.snapshot().firstTouchCount>0,null,{timeout:12000,polling:50});
  const s=await state(page);expectPhysicalFirstTouch(s.lastFirstTouch);
  expect(s.lastFirstTouch.source).toBe('user');expect(s.lastFirstTouch.actor).toBe(first);
  expect(s.lastFirstTouch.outgoing[2]).toBeLessThan(-1);
});

test('gerçek W ara pası boş alana gider, koşan alıcının önünde karşılanır ve koşu sürer',async({page})=>{
  test.setTimeout(120000);await waitForGame(page);await mode(page,'match');
  await page.keyboard.down('ArrowRight');await page.keyboard.down('KeyS');await advance(page,110);
  const normalAim=await state(page);await page.keyboard.up('KeyS');await page.keyboard.up('ArrowRight');
  await advance(page,230);const normal=await state(page);
  expect(normal.lastAction).toBe('pass');const normalTarget=normal.passTarget;
  await mode(page,'match');
  await page.keyboard.down('ArrowRight');await page.keyboard.down('KeyW');await advance(page,110);
  const aim=await state(page);expect(aim.intendedReceiver).toBe(normalAim.intendedReceiver);
  expect(aim.receiverLineVisible).toBe(true);
  await page.keyboard.up('KeyW');await page.keyboard.up('ArrowRight');await advance(page,230);
  let s=await state(page);expect(s.lastAction).toBe('through');
  expect(s.passTarget[2]).toBeLessThan(normalTarget[2]-2.5);
  expect(s.ballControlled).toBe(false);
  for(let i=0;i<40&&!s.lastReceiveRun;i++){await advance(page,25);s=await state(page);}
  expect(s.lastReceiveRun,'top gerçekten alıcının koşusuna ulaşmalı').not.toBeNull();
  expect(s.activeActor).toBe(aim.intendedReceiver);expect(s.match.owner).toBe('own');
  expect(s.lastReceiveRun.actor).toBe(aim.intendedReceiver);
  expect(s.lastReceiveRun.speed).toBeGreaterThan(5.5);
  expect(s.lastReceiveRun.ballAhead,'top koşucunun arkasında değil önünde olmalı').toBeGreaterThan(0);
  expect(Math.hypot(s.lastReceiveRun.ball[0]-s.lastReceiveRun.player[0],s.lastReceiveRun.ball[2]-s.lastReceiveRun.player[2])).toBeLessThan(.85);
  const before=s.player;await advance(page,350);s=await state(page);
  expect(s.match.owner).toBe('own');expect(s.player[2]).toBeLessThan(before[2]-1.5);
  expect(Math.hypot(s.ball[0]-s.player[0],s.ball[2]-s.player[2])).toBeLessThan(1.6);
});

test('klavyeyle geçilen arkadaki rakip yalnız yakınlıkla topu çekemez',async({page})=>{
  test.setTimeout(90000);await waitForGame(page);await mode(page,'match');
  // Sprint diagonally around the first defender, then run straight ahead.
  await page.keyboard.down('ArrowDown');await page.keyboard.down('ArrowRight');await page.keyboard.down('KeyE');
  await advance(page,300);await page.keyboard.up('ArrowDown');await advance(page,1200);
  const geometry=s=>s.match.opponents.map(pos=>{
    const dx=pos[0]-s.player[0],dz=pos[2]-s.player[2],d=Math.hypot(dx,dz);
    return {d,behind:(dx*s.playerDirection[0]+dz*s.playerDirection[2])/d};
  }).sort((a,b)=>a.d-b.d)[0];
  let s=await state(page),near=geometry(s);
  expect(s.match.owner).toBe('own');expect(near.d).toBeLessThan(1.9);expect(near.behind).toBeLessThan(-.25);
  expect(s.match.lastTackle.success).toBe(false);expect(s.match.lastTackle.reason).toBe('body');
  expect(s.match.lastTackle.ballDistance).toBeLessThan(1.36);
  const start=s.player;await advance(page,1000);s=await state(page);near=geometry(s);
  expect(s.match.owner).toBe('own');expect(near.d).toBeLessThan(2);expect(near.behind).toBeLessThan(-.25);
  expect(s.player[2]).toBeLessThan(start[2]-5);
  await page.keyboard.up('ArrowRight');await page.keyboard.up('KeyE');
});

test('C vücutla topu korur, hareket eder; süresiz dokunulmazlık sağlamaz',async({page})=>{
  test.setTimeout(120000);await waitForGame(page);await mode(page,'match');
  await advance(page,2050);let unprotected=await state(page);
  expect(unprotected.match.owner).toBe('opponent');expect(unprotected.match.lastTackle.success).toBe(true);

  await mode(page,'match');await page.keyboard.down('KeyC');await advance(page,2300);
  let s=await state(page);expect(s.playerShielding).toBe(true);expect(s.match.owner).toBe('own');
  expect(s.playerShieldPressure).toBeGreaterThan(0);
  await expect(page.locator('#shield-indicator')).toHaveClass(/active/);
  const opponent=s.match.opponents[0], bx=s.ball[0]-s.player[0],bz=s.ball[2]-s.player[2];
  const ox=opponent[0]-s.player[0],oz=opponent[2]-s.player[2];
  expect(bx*ox+bz*oz,'vücut top ile rakip arasında').toBeLessThan(0);
  const from=s.player;await page.keyboard.down('ArrowDown');await advance(page,300);s=await state(page);
  expect(s.match.owner).toBe('own');expect(s.player[0]).toBeGreaterThan(from[0]+.4);
  expect(s.playerSpeed).toBeLessThan(4.2);await page.keyboard.up('ArrowDown');await page.keyboard.up('KeyC');

  // Standing still and holding C indefinitely must not make possession
  // invulnerable: an opponent can eventually get around to the exposed side.
  await mode(page,'match');await page.keyboard.down('KeyC');let exposed;
  for(let i=0;i<30;i++){await advance(page,200);s=await state(page);if(s.match.owner==='opponent'){exposed=s;break;}}
  await page.keyboard.up('KeyC');
  expect(exposed,'savunmacı uzun baskıda ön tarafa geçebilmeli').toBeTruthy();
  expect(exposed.match.clock).toBeGreaterThan(2.5);expect(exposed.match.lastTackle.shield).toBe(true);
  expect(exposed.match.lastTackle.success).toBe(true);expect(exposed.match.lastTackle.bodyFront).toBeGreaterThan(-.25);
  expect(exposed.match.lastTackle.ballDistance).toBeLessThan(1.36);
});

test('frikikte geri adım, koşu, ayak teması ve devam hareketi ayrı görünür',async({page})=>{
  test.setTimeout(120000);await waitForGame(page);await mode(page,'free-kick');
  const start=await state(page),ball=start.ball;await advance(page,450);let s=await state(page);
  expect(s.freeKickStage).toBe('backing');expect(s.ball).toEqual(ball);
  expect(Math.hypot(s.player[0]-start.player[0],s.player[2]-start.player[2])).toBeGreaterThan(.9);
  expect(['walk','sprint']).toContain(s.playerAction);
  await advance(page,600);s=await state(page);expect(s.freeKickStage).toBe('ready');
  const prepared=s.player;const setupPicture=await page.screenshot();
  await page.keyboard.down('KeyD');await advance(page,450);await page.keyboard.up('KeyD');
  await advance(page,300);s=await state(page);expect(s.freeKickStage).toBe('approach');expect(s.ball).toEqual(ball);
  expect(Math.hypot(s.player[0]-prepared[0],s.player[2]-prepared[2])).toBeGreaterThan(.7);
  expect(['walk','sprint']).toContain(s.playerAction);const runPicture=await page.screenshot();
  await advance(page,450);s=await state(page);expect(s.freeKickStage).toBe('strike');
  expect(s.playerAction).toBe('free_kick');expect(s.playerKickTime).toBeGreaterThan(.3);
  expect(s.ball).toEqual(ball);expect(s.shots).toBe(0);
  expect(Math.hypot(s.player[0]-ball[0],s.player[2]-ball[2])).toBeLessThan(1.2);
  await advance(page,400);s=await state(page);expect(s.shots).toBe(1);expect(s.lastAction).toBe('free_curve');
  expect(s.ball).not.toEqual(ball);expect(s.playerKickTime).toBeGreaterThan(0);
  expect(runPicture.equals(setupPicture)).toBe(false);

  // Full power still releases automatically while the preparation completes.
  await reset(page);const beforeAuto=(await state(page)).shots;
  await page.keyboard.down('KeyD');await advance(page,2200);s=await state(page);
  expect(s.lastAutoFired).toBe(true);expect(s.shots).toBe(beforeAuto+1);
  await advance(page,500);expect((await state(page)).shots).toBe(beforeAuto+1);await page.keyboard.up('KeyD');
});

test('frikik hazırlığı ve yaklaşma S ile iptal edilir; C+D plase ve Blitz olarak çalışır',async({page})=>{
  test.setTimeout(150000);await waitForGame(page);await mode(page,'free-kick');
  const ball=(await state(page)).ball;
  // An early shot is queued even while stepping back; cancellation must not
  // leave a hidden action that kicks the ball later.
  await hold(page,'KeyD',200);await advance(page,160);let s=await state(page);
  expect(s.pendingAction).toBe('free_curve');expect(s.freeKickStage).toBe('backing');
  await page.keyboard.press('KeyS');await advance(page,1800);s=await state(page);
  expect(s.pendingAction).toBeNull();expect(s.shots).toBe(0);expect(s.ball).toEqual(ball);
  expect(s.freeKickStage).toBe('ready');
  // Cancel a second attempt mid-approach, then ensure preparation is usable.
  await hold(page,'KeyD',360);await advance(page,300);expect((await state(page)).freeKickStage).toBe('approach');
  await page.keyboard.press('KeyS');await advance(page,1800);s=await state(page);
  expect(s.pendingAction).toBeNull();expect(s.shots).toBe(0);expect(s.ball).toEqual(ball);
  expect(s.freeKickStage).toBe('ready');

  // Default Blitz mode: C can be pressed before D.
  await page.keyboard.down('KeyC');await hold(page,'KeyD',540);await page.keyboard.up('KeyC');
  expect((await state(page)).pendingAction).toBe('blitz');await advance(page,1500);s=await state(page);
  expect(s.shots).toBe(1);expect(s.lastAction).toBe('blitz');
  // Turning Blitz off restores finesse; D then C must also work.
  await reset(page);await menu(page);await clickControlled(page,'#blitz-button');await resume(page);
  const count=(await state(page)).shots;await page.keyboard.down('KeyD');await advance(page,100);
  await page.keyboard.down('KeyC');await advance(page,440);await page.keyboard.up('KeyD');await page.keyboard.up('KeyC');
  expect((await state(page)).pendingAction).toBe('finesse');await advance(page,1500);s=await state(page);
  expect(s.shots).toBe(count+1);expect(s.lastAction).toBe('finesse');
});

test('W yanlara, çapraza ve geriye oynandığında koşucu topun yolunu kaçırmaz',async({page})=>{
  test.setTimeout(180000);await waitForGame(page);
  for(const arrows of [['ArrowUp'],['ArrowDown'],['ArrowLeft'],['ArrowRight','ArrowUp'],['ArrowRight','ArrowDown']]){
    await mode(page,'match');for(const key of arrows)await page.keyboard.down(key);
    await page.keyboard.down('KeyW');await advance(page,100);const aimed=await state(page);
    expect(aimed.intendedReceiver,arrows.join('+')).toBeGreaterThanOrEqual(0);
    await page.keyboard.up('KeyW');for(const key of arrows)await page.keyboard.up(key);
    let s=await state(page);
    for(let t=0;t<2600;t+=50){
      await advance(page,50);s=await state(page);
      if(s.match.owner==='opponent'||(s.ballControlled&&s.activeActor===aimed.intendedReceiver&&s.lastAction==='through'))break;
    }
    expect(s.lastAction,arrows.join('+')).toBe('through');
    expect(s.match.owner,arrows.join('+')).toBe('own');expect(s.activeActor,arrows.join('+')).toBe(aimed.intendedReceiver);
    expect(s.ballControlled).toBe(true);
    expect(Math.hypot(s.ball[0]-s.player[0],s.ball[2]-s.player[2])).toBeLessThan(1);
    if(s.lastReceiveRun)expect(s.lastReceiveRun.ballAhead).toBeGreaterThanOrEqual(-.02);
  }
});

test('ara pas üstüne tek pas hazırlanır; rakip araya girerse komut iptal olur',async({page})=>{
  test.setTimeout(150000);await waitForGame(page);await mode(page,'match');
  await page.keyboard.down('ArrowRight');await page.keyboard.down('KeyW');await advance(page,100);
  const first=(await state(page)).intendedReceiver;await page.keyboard.up('KeyW');await page.keyboard.up('ArrowRight');
  await queueKey(page,'ArrowRight');expect((await state(page)).bufferedPass).toBe('pass');
  let s=await waitFirstTouch(page);expect(s.lastFirstTouch.actor).toBe(first);
  expect(s.lastFirstTouch.kind).toBe('pass');expect(s.lastFirstTouch.source).toBe('user');

  await page.evaluate(()=>{let seed=771;Math.random=()=>((seed=Math.imul(1664525,seed)+1013904223|0)>>>0)/4294967296;});
  await mode(page,'match');await advance(page,1200);
  await page.keyboard.down('ArrowRight');await page.keyboard.down('ArrowDown');await page.keyboard.down('KeyW');await advance(page,100);
  const aimed=await state(page);await page.keyboard.up('KeyW');await page.keyboard.up('ArrowRight');await page.keyboard.up('ArrowDown');
  await queueKey(page,'ArrowRight');expect((await state(page)).bufferedPass).toBe('pass');
  for(let t=0;t<1500;t+=25){await advance(page,25);s=await state(page);if(s.match.owner==='opponent'||s.firstTouchCount>0)break;}
  expect(s.match.owner).toBe('opponent');expect(s.activeActor).not.toBe(aimed.intendedReceiver);
  expect(s.firstTouchCount).toBe(0);expect(s.bufferedPass).toBeNull();
  expect(Math.hypot(s.ball[0]-s.match.ownerPosition[0],s.ball[2]-s.match.ownerPosition[2])).toBeLessThan(1);
});

test('gerçek zamanlı klavyeyle ara pas koşucunun önüne ulaşır',async({page})=>{
  test.setTimeout(90000);await waitForGame(page,false);await page.locator('#practice-match').click();
  await page.keyboard.down('ArrowRight');await page.keyboard.down('KeyW');await page.waitForTimeout(100);
  const aimed=await state(page);expect(aimed.charging).toBe(true);
  await page.keyboard.up('KeyW');await page.keyboard.up('ArrowRight');
  await page.waitForFunction(target=>{
    const s=window.__SAHA_DEV__.snapshot();return s.lastReceiveRun?.actor===target&&s.match.owner==='own';
  },aimed.intendedReceiver,{timeout:12000,polling:50});
  const s=await state(page);expect(s.activeActor).toBe(aimed.intendedReceiver);
  expect(s.lastReceiveRun.ballAhead).toBeGreaterThanOrEqual(-.02);expect(s.lastReceiveRun.speed).toBeGreaterThan(1.5);
});
