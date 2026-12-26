import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyRadialDeadzone,
  detectGamepadProfile,
  GamepadPoller,
  getInputGlyphs,
  shouldSuppressMouseAfterTouch,
  type GamepadLike,
} from './inputSystem';

function makePad(overrides: Partial<GamepadLike> = {}): GamepadLike {
  return {
    id: 'Xbox Wireless Controller (STANDARD GAMEPAD)',
    connected: true,
    axes: [0, 0, 0, 0],
    buttons: Array.from({ length: 16 }, () => ({ pressed: false, value: 0 })),
    ...overrides,
  };
}

test('detectGamepadProfile identifies Xbox, PlayStation, Nintendo, and generic pads', () => {
  assert.equal(detectGamepadProfile('Xbox Wireless Controller (045e)'), 'xbox');
  assert.equal(detectGamepadProfile('Sony DualSense Wireless Controller (054c)'), 'playstation');
  assert.equal(detectGamepadProfile('Nintendo Switch Pro Controller (057e)'), 'nintendo');
  assert.equal(detectGamepadProfile('Unknown USB HID Pad'), 'generic');
});

test('applyRadialDeadzone zeroes jitter and rescales outer range cleanly', () => {
  const inside = applyRadialDeadzone(0.08, -0.09, 0.16);
  assert.equal(inside.x, 0);
  assert.equal(inside.y, 0);
  assert.equal(inside.magnitude, 0);

  const half = applyRadialDeadzone(0.58, 0, 0.16);
  assert.ok(Math.abs(half.x - 0.5) < 0.01);
  assert.ok(Math.abs(half.magnitude - 0.5) < 0.01);

  const diagonal = applyRadialDeadzone(1, 1, 0.16);
  assert.ok(Math.abs(diagonal.magnitude - 1) < 1e-6);
});

test('GamepadPoller emits rising-edge actions, analog movement, D-Pad, and auto-sprint', () => {
  const poller = new GamepadPoller();

  // Frame 1: idle pad is NOT marked active (does not steal focus from KBM)
  const idle = poller.sampleFromPad(makePad());
  assert.equal(idle.connected, true);
  assert.equal(idle.active, false);
  assert.equal(idle.edges.jumpPressed, false);

  // Frame 2: pressing A triggers jumpPressed edge once and marks active
  const buttonsDown = Array.from({ length: 16 }, (_, i) => ({ pressed: i === 0, value: i === 0 ? 1 : 0 }));
  const press = poller.sampleFromPad(makePad({ buttons: buttonsDown }));
  assert.equal(press.active, true);
  assert.equal(press.edges.jumpPressed, true);

  // Frame 3: holding A does not re-fire jumpPressed edge
  const hold = poller.sampleFromPad(makePad({ buttons: buttonsDown }));
  assert.equal(hold.edges.jumpPressed, false);

  // Frame 4: full left-stick forward (axes[1] = -1) -> moveY = +1, auto-sprint = true
  const run = poller.sampleFromPad(makePad({ axes: [0, -1, 0, 0] }));
  assert.equal(run.active, true);
  assert.ok(run.moveY > 0.99);
  assert.equal(run.sprint, true);

  // Frame 5: D-pad right moves right cleanly without forced auto-sprint
  const dpadBtns = Array.from({ length: 16 }, (_, i) => ({ pressed: i === 15, value: i === 15 ? 1 : 0 }));
  const dpad = poller.sampleFromPad(makePad({ buttons: dpadBtns }));
  assert.equal(dpad.moveX, 1);
  assert.equal(dpad.sprint, false);

  // Frame 6: D-pad down fires navDownPressed once, holding does not re-fire
  const downBtns = Array.from({ length: 16 }, (_, i) => ({ pressed: i === 13, value: i === 13 ? 1 : 0 }));
  const navDown1 = poller.sampleFromPad(makePad({ buttons: downBtns }));
  assert.equal(navDown1.edges.navDownPressed, true);
  const navDown2 = poller.sampleFromPad(makePad({ buttons: downBtns }));
  assert.equal(navDown2.edges.navDownPressed, false);

  // Frame 7: Left stick pushed up fires navUpPressed once
  const navUp = poller.sampleFromPad(makePad({ axes: [0, -0.9, 0, 0] }));
  assert.equal(navUp.edges.navUpPressed, true);

  // Frame 8: disconnect resets cleanly
  const off = poller.sampleFromPad(null);
  assert.equal(off.connected, false);
  assert.equal(off.active, false);
});

test('shouldSuppressMouseAfterTouch blocks synthetic mouse events after recent touch', () => {
  assert.equal(shouldSuppressMouseAfterTouch(1200, 1000, 750), true);
  assert.equal(shouldSuppressMouseAfterTouch(2000, 1000, 750), false);
  assert.equal(shouldSuppressMouseAfterTouch(500, 0, 750), false);
});

test('getInputGlyphs returns distinct labels for kbm, gamepad profiles, and touch', () => {
  assert.equal(getInputGlyphs('kbm', 'generic').interactShort, 'E');
  assert.equal(getInputGlyphs('gamepad', 'xbox').interactShort, 'X');
  assert.equal(getInputGlyphs('gamepad', 'playstation').interactShort, '□');
  assert.equal(getInputGlyphs('gamepad', 'nintendo').interactShort, 'Y');
  assert.equal(getInputGlyphs('touch', 'generic').deviceLabel, 'Dotyk');
});
