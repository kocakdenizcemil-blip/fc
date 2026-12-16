from pathlib import Path

css_content = """@import '@fontsource/manrope/400.css';
@import '@fontsource/manrope/500.css';
@import '@fontsource/manrope/600.css';
@import '@fontsource/manrope/700.css';
@import '@fontsource/manrope/800.css';
@import '@fontsource/barlow-condensed/600.css';
@import '@fontsource/barlow-condensed/700.css';

:root {
  --bg: #091411;
  --ink: #e9f6ec;
  --muted: #8aa79a;
  --line: #1d3a2e;
  --accent: #c9ff39;
  --accent-2: #4dd0a0;
  --panel: #0f1f19;
  --shadow: 0 20px 60px rgba(0,0,0,.55);
  --radius: 14px;
}

* { box-sizing: border-box; }

html, body {
  margin: 0; padding: 0; height: 100%;
  background: var(--bg);
  color: var(--ink);
  font-family: 'Manrope', system-ui, sans-serif;
  overscroll-behavior: none;
}

#app, #game { height: 100%; }
#game { position: relative; overflow: hidden; user-select: none; }

.game-canvas { position: absolute; inset: 0; width: 100%; height: 100%; }
.game-canvas canvas { display: block; width: 100%; height: 100%; }

.screen-tint {
  position: absolute; inset: 0; pointer-events: none;
  background:
    radial-gradient(circle at 70% 10%, rgba(77,208,160,.08), transparent 55%),
    radial-gradient(circle at 10% 90%, rgba(201,255,57,.06), transparent 55%);
}

/* HUD */
.scoreboard {
  position: absolute; top: 14px; left: 50%; transform: translateX(-50%);
  display: flex; align-items: center; gap: 10px;
  padding: 8px 16px;
  background: rgba(9,20,17,.82);
  border: 1px solid var(--line);
  border-radius: 999px;
  font-family: 'Barlow Condensed', sans-serif;
  letter-spacing: .04em; font-weight: 700; font-size: 20px;
  z-index: 10; backdrop-filter: blur(8px);
}
.scoreboard strong { font-size: 22px; color: var(--accent); }
.scoreboard .score-dash { color: var(--muted); }
.scoreboard .score-label { font-size: 12px; color: var(--muted); font-weight: 600; }
.team-badge { font-size: 12px; padding: 3px 8px; border-radius: 999px; background: #123122; color: var(--accent); }
.team-badge.away { background: #1f3a12; color: #b8f15a; }
.match-clock { font-size: 16px; color: var(--ink); padding: 0 8px; }

.esc-hint {
  position: absolute; top: 14px; right: 14px;
  background: rgba(9,20,17,.82); border: 1px solid var(--line);
  color: var(--ink); border-radius: 10px; padding: 6px 10px;
  font-size: 12px; letter-spacing: .08em; cursor: pointer; z-index: 10;
}

kbd {
  display: inline-block; padding: 1px 6px; border-radius: 5px;
  background: #1b3328; border: 1px solid #2b4d3c;
  font-size: 11px; font-weight: 700; color: var(--accent); margin-right: 4px;
}

.fc-player-plate {
  position: absolute; left: 16px; bottom: 16px; min-width: 200px;
  padding: 10px 14px;
  background: linear-gradient(180deg, rgba(15,31,25,.94), rgba(9,20,17,.94));
  border: 1px solid var(--line); border-radius: var(--radius); z-index: 9;
}
.plate-top { display: flex; align-items: center; gap: 10px; }
.plate-num { font-family: 'Barlow Condensed', sans-serif; font-size: 30px; font-weight: 700; color: var(--accent); line-height: 1; }
.plate-top strong { font-size: 13px; letter-spacing: .12em; color: var(--ink); }
.plate-stamina { margin-top: 8px; height: 6px; background: #1a3226; border-radius: 999px; overflow: hidden; }
.plate-stamina-fill { height: 100%; width: 100%; background: linear-gradient(90deg, var(--accent-2), var(--accent)); transition: width .18s linear; }

.fc-radar-wrap {
  position: absolute; bottom: 16px; left: 50%; transform: translateX(-50%);
  padding: 6px; background: rgba(9,20,17,.82);
  border: 1px solid var(--line); border-radius: 12px; z-index: 9;
}
.fc-radar-wrap canvas { display: block; border-radius: 8px; }

.quick-controls {
  position: absolute; bottom: 18px; right: 18px;
  display: flex; flex-wrap: wrap; gap: 10px; max-width: 340px;
  justify-content: flex-end; font-size: 11px; color: var(--muted); z-index: 9;
}

.placement-hint {
  position: absolute; top: 64px; left: 50%; transform: translateX(-50%);
  background: rgba(9,20,17,.92); border: 1px solid var(--line);
  padding: 8px 14px; border-radius: 999px; font-size: 12px;
  display: flex; align-items: center; gap: 10px; z-index: 10;
}
.placement-hint button {
  background: var(--accent); color: #0a1a12; border: 0;
  border-radius: 999px; padding: 4px 10px; font-weight: 700; cursor: pointer;
}

.toast {
  position: absolute; top: 50%; left: 50%;
  transform: translate(-50%, -50%) scale(.96);
  background: rgba(9,20,17,.94); border: 1px solid var(--line);
  padding: 10px 18px; border-radius: 12px;
  font-size: 13px; letter-spacing: .06em;
  opacity: 0; pointer-events: none;
  transition: opacity .18s ease, transform .18s ease; z-index: 20;
}
.toast.show { opacity: 1; transform: translate(-50%, -50%) scale(1); }

.charge-panel {
  position: absolute; left: 50%; bottom: 90px; transform: translateX(-50%);
  width: min(360px, 80vw); padding: 12px 14px;
  background: rgba(9,20,17,.92); border: 1px solid var(--line);
  border-radius: var(--radius); z-index: 10;
}
.charge-label { display: flex; justify-content: space-between; font-size: 12px; letter-spacing: .08em; color: var(--muted); }
.charge-label strong { color: var(--accent); }
.charge-track { position: relative; margin-top: 8px; height: 10px; background: #142a20; border-radius: 999px; overflow: hidden; }
.charge-fill { height: 100%; width: 0; background: linear-gradient(90deg, var(--accent-2), var(--accent)); transition: width .08s linear; }
.charge-track span { position: absolute; top: 0; bottom: 0; width: 1px; background: rgba(255,255,255,.12); }
.charge-track span:nth-child(2) { left: 33%; }
.charge-track span:nth-child(3) { left: 66%; }
.charge-track span:nth-child(4) { right: 0; }
.charge-hint { margin-top: 6px; font-size: 10px; letter-spacing: .08em; color: var(--muted); }

/* Mobil */
.mobile-controls { position: absolute; inset: 0; display: none; pointer-events: none; z-index: 12; }
.touch-stick, .touch-buttons { pointer-events: auto; }
.touch-stick {
  position: absolute; left: 18px; bottom: 18px; width: 128px; height: 128px;
  border-radius: 50%; background: rgba(9,20,17,.35);
  border: 1px solid rgba(201,255,57,.18); display: grid; place-items: center;
}
.touch-stick-base { width: 100%; height: 100%; border-radius: 50%; background: radial-gradient(circle, rgba(201,255,57,.06), transparent 65%); }
.touch-stick-knob {
  position: absolute; width: 54px; height: 54px; border-radius: 50%;
  background: radial-gradient(circle, var(--accent), #7bb22a);
  box-shadow: 0 0 24px rgba(201,255,57,.35);
}
.touch-buttons { position: absolute; right: 18px; bottom: 18px; display: flex; flex-direction: column; gap: 10px; align-items: flex-end; }
.touch-row-top { display: flex; gap: 8px; }
.touch-diamond { position: relative; width: 168px; height: 168px; }
.touch-btn {
  background: rgba(9,20,17,.78); border: 1px solid var(--line);
  color: var(--ink); border-radius: 16px; padding: 10px 12px;
  font-family: 'Manrope', sans-serif; font-size: 12px; font-weight: 700;
  letter-spacing: .06em; display: grid; place-items: center; gap: 2px;
  cursor: pointer; -webkit-tap-highlight-color: transparent;
}
.touch-btn small { font-size: 9px; color: var(--muted); font-weight: 600; letter-spacing: .04em; }
.touch-btn.is-pressed { background: rgba(201,255,57,.22); border-color: var(--accent); }
.touch-btn.mod { padding: 8px 10px; font-size: 11px; }
.touch-btn.sprint { background: rgba(201,255,57,.18); color: var(--accent); }
.touch-btn.action { position: absolute; width: 64px; height: 64px; border-radius: 50%; font-size: 11px; }
.touch-btn.action.through { top: 0; left: 50%; transform: translateX(-50%); }
.touch-btn.action.cross { bottom: 0; left: 50%; transform: translateX(-50%); }
.touch-btn.action.pass { top: 50%; left: 0; transform: translateY(-50%); }
.touch-btn.action.shoot { top: 50%; right: 0; transform: translateY(-50%); }

/* Menü */
.menu-overlay {
  position: fixed; inset: 0; background: rgba(4,10,8,.78);
  backdrop-filter: blur(10px); display: grid; place-items: center;
  padding: 24px; z-index: 50;
}
.menu-shell {
  width: min(980px, 96vw); max-height: 92vh; overflow: auto;
  background: linear-gradient(180deg, #10231b, #081510);
  border: 1px solid var(--line); border-radius: 20px;
  box-shadow: var(--shadow); padding: 20px 24px 16px;
}
.menu-topline { display: flex; justify-content: space-between; font-size: 11px; letter-spacing: .14em; color: var(--muted); }
.menu-topline b { color: var(--accent); }
.menu-topline small { color: var(--accent-2); }
.menu-heading { display: flex; justify-content: space-between; align-items: flex-start; margin-top: 14px; gap: 16px; }
.menu-heading .eyebrow { font-size: 10px; letter-spacing: .24em; color: var(--accent-2); }
.menu-heading h1 { margin: 4px 0 2px; font-family: 'Barlow Condensed', sans-serif; font-size: 44px; letter-spacing: .02em; line-height: 1; }
.menu-heading h1 em { color: var(--accent); font-style: normal; }
.menu-heading p { margin: 0; font-size: 11px; letter-spacing: .18em; color: var(--muted); }
.menu-esc-close { background: transparent; border: 1px solid var(--line); border-radius: 10px; padding: 6px 10px; color: var(--muted); cursor: pointer; }
.menu-content { margin-top: 18px; }
.menu-page.is-hidden { display: none; }

.home-layout { display: grid; grid-template-columns: 1.2fr .9fr; gap: 20px; }
.main-actions { display: flex; flex-direction: column; gap: 10px; }
.menu-button {
  display: flex; justify-content: space-between; align-items: center;
  width: 100%; background: #0f2219; border: 1px solid var(--line);
  color: var(--ink); border-radius: var(--radius); padding: 14px 16px;
  font-size: 13px; font-weight: 700; letter-spacing: .04em; cursor: pointer; text-align: left;
}
.menu-button small { display: block; color: var(--muted); font-weight: 500; font-size: 10px; letter-spacing: .06em; margin-top: 2px; }
.menu-button b { color: var(--accent); font-size: 18px; }
.menu-button.primary { background: linear-gradient(120deg, var(--accent), #7bb22a); color: #071810; border-color: transparent; }
.menu-button.primary b { color: #071810; }
.menu-button.compact { padding: 10px 14px; }
.menu-settings { background: #0c1d16; border: 1px solid var(--line); border-radius: var(--radius); padding: 14px; display: flex; flex-direction: column; gap: 10px; }
.settings-heading { display: flex; justify-content: space-between; font-size: 11px; letter-spacing: .16em; color: var(--muted); }
.setting { display: flex; justify-content: space-between; align-items: center; gap: 10px; }
.setting strong { display: block; font-size: 12px; letter-spacing: .08em; }
.setting small { display: block; color: var(--muted); font-size: 10px; letter-spacing: .04em; }
.setting button { background: #142a20; border: 1px solid var(--line); color: var(--ink); border-radius: 10px; padding: 6px 10px; font-size: 11px; font-weight: 700; cursor: pointer; }
.setting .status-dot { display: inline-block; width: 7px; height: 7px; border-radius: 50%; background: var(--accent); margin-right: 6px; }
.camera-choices { display: flex; gap: 6px; }
.camera-choices button { flex: 1; background: #142a20; border: 1px solid var(--line); color: var(--muted); border-radius: 10px; padding: 6px 0; font-size: 10px; letter-spacing: .06em; cursor: pointer; }
.camera-choices button[aria-pressed='true'] { color: #071810; background: var(--accent); border-color: transparent; font-weight: 700; }
.menu-links { display: flex; gap: 8px; }
.menu-links button { flex: 1; background: transparent; border: 1px solid var(--line); color: var(--accent); border-radius: 10px; padding: 8px 10px; font-size: 11px; letter-spacing: .06em; cursor: pointer; }

.page-header { display: flex; justify-content: space-between; align-items: flex-end; }
.page-header h2 { font-family: 'Barlow Condensed', sans-serif; font-size: 32px; margin: 4px 0 0; letter-spacing: .02em; }
.back-button { background: transparent; border: 1px solid var(--line); color: var(--muted); border-radius: 10px; padding: 6px 10px; font-size: 11px; cursor: pointer; }
.practice-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; margin-top: 14px; }
.practice-grid button { display: grid; grid-template-columns: auto 1fr auto; grid-template-rows: auto auto; align-items: center; column-gap: 10px; text-align: left; background: #0f2219; border: 1px solid var(--line); border-radius: var(--radius); padding: 12px 14px; color: var(--ink); cursor: pointer; }
.practice-grid button b { grid-row: span 2; font-family: 'Barlow Condensed', sans-serif; font-size: 26px; color: var(--accent); }
.practice-grid button strong { font-size: 12px; letter-spacing: .08em; }
.practice-grid button small { grid-column: 2; font-size: 10px; color: var(--muted); }
.practice-grid button span { grid-row: span 2; color: var(--accent); }
.practice-grid button[aria-pressed='true'] { border-color: var(--accent); box-shadow: 0 0 0 1px var(--accent) inset; }
.placement-card { margin-top: 12px; display: flex; justify-content: space-between; align-items: center; background: #0c1d16; border: 1px dashed var(--line); border-radius: var(--radius); padding: 12px 14px; }
.placement-card strong { display: block; font-size: 12px; letter-spacing: .06em; }
.placement-card small { display: block; color: var(--muted); font-size: 10px; }
.placement-card button { background: var(--accent); color: #071810; border: 0; border-radius: 10px; padding: 8px 12px; font-weight: 700; cursor: pointer; }
.page-foot { margin-top: 10px; color: var(--muted); font-size: 10px; letter-spacing: .12em; }
.page-copy { color: var(--muted); font-size: 12px; }

.guide-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; margin-top: 14px; }
.guide-grid > div { display: flex; gap: 10px; align-items: center; background: #0f2219; border: 1px solid var(--line); border-radius: 10px; padding: 8px 10px; font-size: 11px; }

.move-list { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; margin-top: 12px; }
.move-list > div { background: #0f2219; border: 1px solid var(--line); border-radius: 10px; padding: 8px 10px; }
.move-list b { display: block; font-size: 11px; letter-spacing: .06em; color: var(--accent); }
.move-list span { display: block; font-size: 10px; color: var(--muted); margin-top: 2px; }

.menu-footer { display: flex; justify-content: space-between; margin-top: 16px; font-size: 10px; letter-spacing: .12em; color: var(--muted); }
.menu-footer i { color: var(--accent); font-style: normal; }

.loading {
  position: fixed; inset: 0; display: grid; place-items: center;
  gap: 12px; background: var(--bg); z-index: 100;
  font-family: 'Barlow Condensed', sans-serif; letter-spacing: .12em;
  transition: opacity .3s ease, visibility .3s ease;
}
.loading strong { font-size: 40px; color: var(--accent); }
.loading.done { opacity: 0; visibility: hidden; }

.error-panel {
  position: fixed; inset: 0; display: grid; place-items: center;
  background: var(--bg); z-index: 110; text-align: center; padding: 24px;
}
.error-panel h2 { font-family: 'Barlow Condensed', sans-serif; font-size: 32px; color: var(--accent); }
.error-panel p { color: var(--muted); }

.is-hidden { display: none !important; }

@media (max-width: 860px) {
  .home-layout { grid-template-columns: 1fr; }
  .practice-grid, .guide-grid, .move-list { grid-template-columns: 1fr; }
  .scoreboard { font-size: 16px; padding: 6px 10px; gap: 6px; }
  .scoreboard strong { font-size: 18px; }
  .fc-player-plate { min-width: 140px; }
  .menu-heading h1 { font-size: 32px; }
  .mobile-controls { display: block; }
  .quick-controls { display: none; }
}

@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after { transition-duration: .01ms !important; }
}
"""

path = Path("src/style.css")
path.write_text(css_content, encoding="utf-8")
print(f"Basarili: {path} dosyasi gecersiz Python kodundan temizlendi ve CSS ile yeniden yazildi.")
