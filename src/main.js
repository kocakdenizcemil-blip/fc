import './style.css';
import { Game } from './game/game.js';

try {
  const game = new Game(document.getElementById('game-canvas'));
  // Read-only state is exposed only in development to make input/physics tests repeatable.
  if (import.meta.env.DEV) window.__SAHA_DEV__ = { snapshot: () => game.snapshot() };
} catch (error) {
  console.error('Oyun başlatılamadı:', error);
  document.getElementById('loading').classList.add('done');
  document.getElementById('error-panel').classList.remove('is-hidden');
  document.getElementById('error-message').textContent = 'WebGL destekli güncel bir tarayıcıyla yeniden dene. Sorun sürerse donanım hızlandırmayı kontrol et.';
}
