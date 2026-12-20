// The composer: the 1280x720 playfield is scaled to fit the window and
// centred, the margin filled with the backdrop colour; then the 3D scene
// from scene.js, the cockpit panel in cockpit view, and the HUD or a menu
// panel from cockpit.js, for whichever screen the game is on.
import { FIELD } from './config.js';
import { createScene } from './scene.js';
import { createCockpit } from './cockpit.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_BRIEFING = 'briefing';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

export function createRenderer(canvas, world) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  const scene = createScene(world);
  const cockpit = createCockpit(world);

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / FIELD.width, height / FIELD.height);
    view.x = (width - FIELD.width * view.scale) / 2;
    view.y = (height - FIELD.height * view.scale) / 2;
  }

  /** Paint one frame: the 3D scene, then the HUD or a panel for the screen. */
  function draw(state, screen, best) {
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = '#0b1013';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    context.textBaseline = 'alphabetic';
    scene.drawWorld(context, state);
    if (state.camera === 'cockpit' && screen !== SCREEN_TITLE) cockpit.drawCockpitPanel(context, state);
    if (screen === SCREEN_TITLE) {
      cockpit.drawTitle(context, state, best);
      return;
    }
    if (screen === SCREEN_BRIEFING) {
      cockpit.drawBriefing(context, state);
      return;
    }
    cockpit.drawHud(context, state, screen);
    if (screen === SCREEN_PAUSED) {
      cockpit.drawPanel(context, 'Paused', ['The islands will wait for you.'], 'Press P to resume');
    } else if (screen === SCREEN_OVER) {
      cockpit.drawOver(context, state, best);
    }
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw };
}
