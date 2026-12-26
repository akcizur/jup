export type InputDevice = 'kbm' | 'gamepad' | 'touch';

export type GamepadProfile = 'xbox' | 'playstation' | 'nintendo' | 'generic';

export interface InputGlyphs {
  deviceLabel: string;
  move: string;
  sprint: string;
  jump: string;
  crouch: string;
  interact: string;
  interactShort: string;
  attack: string;
  block: string;
  camLeft: string;
  camRight: string;
  resetCam: string;
  zoom: string;
  pause: string;
  confirm: string;
  back: string;
  hintGameplay: string;
  hintBuild: string;
  hintMenu: string;
}

export interface AnalogStickResult {
  x: number;
  y: number;
  magnitude: number;
}

export interface GamepadActionEdges {
  jumpPressed: boolean;
  interactPressed: boolean;
  attackPressed: boolean;
  crouchToggle: boolean;
  camLeftPressed: boolean;
  camRightPressed: boolean;
  resetCamPressed: boolean;
  pausePressed: boolean;
  confirmPressed: boolean;
  backPressed: boolean;
  mutePressed: boolean;
  tabPrevPressed: boolean;
  tabNextPressed: boolean;
  navUpPressed: boolean;
  navDownPressed: boolean;
}

export interface GamepadPollResult {
  connected: boolean;
  id: string | null;
  profile: GamepadProfile;
  active: boolean; // true when user actually pressed a button or moved a stick this frame
  moveX: number; // -1..1 (right +)
  moveY: number; // -1..1 (up/forward +)
  moveMagnitude: number; // 0..1
  zoomDelta: number; // -1..1 (positive = zoom out, negative = zoom in)
  panX: number; // -1..1
  panY: number; // -1..1
  sprint: boolean;
  blockHeld: boolean;
  edges: GamepadActionEdges;
}

export interface GamepadLike {
  id: string;
  connected: boolean;
  axes: ArrayLike<number>;
  buttons: ArrayLike<{ pressed: boolean; value: number }>;
}

export interface TouchInputState {
  moveX: number; // -1..1 (right +)
  moveY: number; // -1..1 (up/forward +)
  sprint: boolean;
  blockHeld: boolean;
  crouchToggle: boolean;
  jumpPressed: boolean;
  interactPressed: boolean;
  attackPressed: boolean;
}

export function createEmptyTouchInput(): TouchInputState {
  return {
    moveX: 0,
    moveY: 0,
    sprint: false,
    blockHeld: false,
    crouchToggle: false,
    jumpPressed: false,
    interactPressed: false,
    attackPressed: false,
  };
}

export const STICK_DEADZONE = 0.16;
export const TRIGGER_THRESHOLD = 0.35;
export const ACTIVITY_STICK_THRESHOLD = 0.28;
export const TOUCH_MOUSE_SUPPRESS_MS = 750;

export function detectGamepadProfile(id: string | null | undefined): GamepadProfile {
  if (!id) return 'generic';
  const s = id.toLowerCase();
  if (
    s.includes('dualsense') ||
    s.includes('dualshock') ||
    s.includes('playstation') ||
    s.includes('sony') ||
    s.includes('054c')
  ) {
    return 'playstation';
  }
  if (
    s.includes('nintendo') ||
    s.includes('switch') ||
    s.includes('joy-con') ||
    s.includes('pro controller') ||
    s.includes('057e')
  ) {
    return 'nintendo';
  }
  if (
    s.includes('xbox') ||
    s.includes('xinput') ||
    s.includes('microsoft') ||
    s.includes('045e') ||
    s.includes('standard gamepad')
  ) {
    return 'xbox';
  }
  return 'generic';
}

export function getGamepadProfileLabel(profile: GamepadProfile): string {
  switch (profile) {
    case 'playstation':
      return 'PlayStation';
    case 'nintendo':
      return 'Nintendo';
    case 'xbox':
      return 'Xbox';
    default:
      return 'Gamepad';
  }
}

export function getInputGlyphs(device: InputDevice, profile: GamepadProfile): InputGlyphs {
  if (device === 'touch') {
    return {
      deviceLabel: 'Dotyk',
      move: 'Joystick',
      sprint: 'Plný tah',
      jump: 'Skok',
      crouch: 'Podřep',
      interact: 'Použít',
      interactShort: 'TAP',
      attack: 'Úder',
      block: 'Kryt',
      camLeft: 'Z',
      camRight: 'X',
      resetCam: 'Home',
      zoom: '2 prsty',
      pause: 'Pauza',
      confirm: 'Klepni',
      back: 'Zpět',
      hintGameplay: 'Levý joystick pohyb · Plný tah běh · Tlačítka vpravo akce · 2 prsty zoom/posun · Z/X kamera 90°',
      hintBuild: '1 prst posun · 2 prsty zoom · Klepnutí postavit · R otočit 90°',
      hintMenu: 'Klepněte na Hrát nebo zvolte nástroj v nabídce',
    };
  }

  if (device === 'gamepad') {
    const label = getGamepadProfileLabel(profile);
    if (profile === 'playstation') {
      return {
        deviceLabel: label,
        move: 'LS / D-Pad',
        sprint: 'L2 / L3',
        jump: '✕',
        crouch: '△',
        interact: '□',
        interactShort: '□',
        attack: '○',
        block: 'R2',
        camLeft: 'L1',
        camRight: 'R1',
        resetCam: 'R3',
        zoom: 'RS ↕',
        pause: 'Options',
        confirm: '✕',
        back: '○',
        hintGameplay:
          'LS pohyb (plný tah běh) · L2 běh · ✕ skok · △ podřep · □ interakce · ○ úder · R2 kryt · L1/R1 kamera · RS zoom · R3 reset · Options menu',
        hintBuild: 'LS posun · RS zoom · L1/R1 kamera 90° · ✕ potvrdit · Options menu',
        hintMenu: '↑↓ / LS vybrat · ✕ potvrdit · Options spustit · L1/R1 nástroje · ○ zpět',
      };
    }
    if (profile === 'nintendo') {
      return {
        deviceLabel: label,
        move: 'LS / D-Pad',
        sprint: 'ZL / L3',
        jump: 'B',
        crouch: 'X',
        interact: 'Y',
        interactShort: 'Y',
        attack: 'A',
        block: 'ZR',
        camLeft: 'L',
        camRight: 'R',
        resetCam: 'R3',
        zoom: 'RS ↕',
        pause: '+',
        confirm: 'B',
        back: 'A',
        hintGameplay:
          'LS pohyb (plný tah běh) · ZL běh · B skok · X podřep · Y interakce · A úder · ZR kryt · L/R kamera · RS zoom · R3 reset · + menu',
        hintBuild: 'LS posun · RS zoom · L/R kamera 90° · B potvrdit · + menu',
        hintMenu: '↑↓ / LS vybrat · B potvrdit · + spustit · L/R nástroje · A zpět',
      };
    }
    // Xbox / Generic
    return {
      deviceLabel: label,
      move: 'LS / D-Pad',
      sprint: 'LT / L3',
      jump: 'A',
      crouch: 'Y',
      interact: 'X',
      interactShort: 'X',
      attack: 'B',
      block: 'RT',
      camLeft: 'LB',
      camRight: 'RB',
      resetCam: 'R3',
      zoom: 'RS ↕',
      pause: 'Menu',
      confirm: 'A',
      back: 'B',
      hintGameplay:
        'LS pohyb (plný tah běh) · LT běh · A skok · Y podřep · X interakce · B úder · RT kryt · LB/RB kamera · RS zoom · R3 reset · Menu pauza',
      hintBuild: 'LS posun · RS zoom · LB/RB kamera 90° · A potvrdit · Menu pauza',
      hintMenu: '↑↓ / LS vybrat · A potvrdit · Menu spustit · LB/RB nástroje · B zpět',
    };
  }

  return {
    deviceLabel: 'Klávesnice',
    move: 'WASD',
    sprint: 'Shift',
    jump: 'Space',
    crouch: 'C',
    interact: 'E',
    interactShort: 'E',
    attack: 'F',
    block: 'Q',
    camLeft: 'Z',
    camRight: 'X',
    resetCam: 'Home',
    zoom: 'Kolečko',
    pause: 'P / Esc',
    confirm: 'Enter',
    back: 'Esc',
    hintGameplay:
      'WASD pohyb · Shift běh · Space skok · C podřep · E interakce · F úder · Q kryt · Z/X kamera 90° · Kolečko zoom · Home reset · P menu',
    hintBuild:
      'Klik postavit · Tah pásu L-trasa · Pravý smazat · R otočit 90° · Shift bez snapu · WASD posun · Kolečko zoom · Ctrl+1..4 uložit · P menu',
    hintMenu: '↑↓ / WS vybrat · Enter spustit · 1–5 nástroje · Z/X kamera 90°',
  };
}

export function applyRadialDeadzone(
  rawX: number,
  rawY: number,
  deadzone: number = STICK_DEADZONE
): AnalogStickResult {
  const x = Number.isFinite(rawX) ? rawX : 0;
  const y = Number.isFinite(rawY) ? rawY : 0;
  const mag = Math.hypot(x, y);
  if (mag <= deadzone) {
    return { x: 0, y: 0, magnitude: 0 };
  }
  const scaledMag = Math.min(1, (mag - deadzone) / Math.max(0.001, 1 - deadzone));
  const scale = scaledMag / mag;
  return {
    x: x * scale,
    y: y * scale,
    magnitude: scaledMag,
  };
}

export function shouldSuppressMouseAfterTouch(
  nowMs: number,
  lastTouchMs: number,
  windowMs: number = TOUCH_MOUSE_SUPPRESS_MS
): boolean {
  return lastTouchMs > 0 && nowMs - lastTouchMs < windowMs;
}

export function detectInitialInputDevice(): InputDevice {
  if (typeof window === 'undefined') return 'kbm';
  try {
    const hasCoarse = window.matchMedia?.('(pointer: coarse)').matches;
    const hasFine = window.matchMedia?.('(pointer: fine)').matches;
    if (hasCoarse && !hasFine) return 'touch';
  } catch {
    // ignore matchMedia errors
  }
  return 'kbm';
}

function emptyEdges(): GamepadActionEdges {
  return {
    jumpPressed: false,
    interactPressed: false,
    attackPressed: false,
    crouchToggle: false,
    camLeftPressed: false,
    camRightPressed: false,
    resetCamPressed: false,
    pausePressed: false,
    confirmPressed: false,
    backPressed: false,
    mutePressed: false,
    tabPrevPressed: false,
    tabNextPressed: false,
    navUpPressed: false,
    navDownPressed: false,
  };
}

function isBtnDown(gp: GamepadLike, index: number): boolean {
  const btn = gp.buttons[index];
  if (!btn) return false;
  return Boolean(btn.pressed) || btn.value >= TRIGGER_THRESHOLD;
}

export class GamepadPoller {
  private prevButtons: boolean[] = [];
  private lastGamepadId: string | null = null;
  private sprintLatched = false;
  private prevNavDir: -1 | 0 | 1 = 0;

  public reset(): void {
    this.prevButtons = [];
    this.sprintLatched = false;
    this.prevNavDir = 0;
  }

  public sampleFromPad(gp: GamepadLike | null | undefined): GamepadPollResult {
    if (!gp || !gp.connected) {
      this.prevButtons = [];
      this.lastGamepadId = null;
      this.sprintLatched = false;
      this.prevNavDir = 0;
      return {
        connected: false,
        id: null,
        profile: 'generic',
        active: false,
        moveX: 0,
        moveY: 0,
        moveMagnitude: 0,
        zoomDelta: 0,
        panX: 0,
        panY: 0,
        sprint: false,
        blockHeld: false,
        edges: emptyEdges(),
      };
    }

    if (this.lastGamepadId !== gp.id) {
      this.lastGamepadId = gp.id;
      this.prevButtons = [];
    }

    const profile = detectGamepadProfile(gp.id);
    const btnCount = Math.min(20, gp.buttons.length);
    const prev = this.prevButtons;
    const cur: boolean[] = [];
    let anyButtonPressed = false;
    let anyButtonDown = false;

    for (let i = 0; i < btnCount; i++) {
      const down = isBtnDown(gp, i);
      cur.push(down);
      if (down) anyButtonDown = true;
      if (down && !prev[i]) anyButtonPressed = true;
    }

    const edge = (idx: number) => Boolean(cur[idx] && !prev[idx]);
    this.prevButtons = cur;

    // Left stick (invert Y so up = +1)
    const rawLx = gp.axes[0] ?? 0;
    const rawLy = -(gp.axes[1] ?? 0);
    const ls = applyRadialDeadzone(rawLx, rawLy, STICK_DEADZONE);

    // D-Pad (12=Up, 13=Down, 14=Left, 15=Right)
    const dpadX = (cur[15] ? 1 : 0) - (cur[14] ? 1 : 0);
    const dpadY = (cur[12] ? 1 : 0) - (cur[13] ? 1 : 0);

    let moveX = ls.x;
    let moveY = ls.y;
    let moveMagnitude = ls.magnitude;
    const usingDpad = dpadX !== 0 || dpadY !== 0;

    if (usingDpad && ls.magnitude < 0.25) {
      const dLen = Math.hypot(dpadX, dpadY) || 1;
      moveX = dpadX / dLen;
      moveY = dpadY / dLen;
      moveMagnitude = 1.0;
    }

    // Right stick (X: pan, Y: zoom)
    const rawRx = gp.axes[2] ?? 0;
    const rawRy = gp.axes[3] ?? 0;
    const rs = applyRadialDeadzone(rawRx, rawRy, STICK_DEADZONE);

    // L3 (10) toggles sprint latch; clears when returning to idle
    if (edge(10)) {
      this.sprintLatched = !this.sprintLatched;
    }
    if (moveMagnitude < 0.08) {
      this.sprintLatched = false;
    }

    const ltHeld = Boolean(cur[6]);
    const rtHeld = Boolean(cur[7]);
    const stickAutoSprint = !usingDpad && ls.magnitude >= 0.88;
    const sprint = ltHeld || this.sprintLatched || stickAutoSprint;

    const navDir: -1 | 0 | 1 =
      cur[12] || rawLy > 0.55 ? -1 : cur[13] || rawLy < -0.55 ? 1 : 0;
    const navUpPressed = navDir === -1 && this.prevNavDir !== -1;
    const navDownPressed = navDir === 1 && this.prevNavDir !== 1;
    this.prevNavDir = navDir;

    const edges: GamepadActionEdges = {
      jumpPressed: edge(0), // A / Cross / B(Nintendo)
      attackPressed: edge(1), // B / Circle / A(Nintendo)
      interactPressed: edge(2), // X / Square / Y(Nintendo)
      crouchToggle: edge(3), // Y / Triangle / X(Nintendo)
      camLeftPressed: edge(4), // LB / L1 / L
      camRightPressed: edge(5), // RB / R1 / R
      mutePressed: edge(8), // View / Share / -
      pausePressed: edge(9), // Menu / Options / +
      resetCamPressed: edge(11), // R3
      confirmPressed: edge(0),
      backPressed: edge(1),
      tabPrevPressed: edge(4),
      tabNextPressed: edge(5),
      navUpPressed,
      navDownPressed,
    };

    const rawStickMoved =
      Math.hypot(rawLx, rawLy) >= ACTIVITY_STICK_THRESHOLD ||
      Math.hypot(rawRx, rawRy) >= ACTIVITY_STICK_THRESHOLD;

    return {
      connected: true,
      id: gp.id,
      profile,
      active: anyButtonPressed || rawStickMoved || (anyButtonDown && usingDpad),
      moveX,
      moveY,
      moveMagnitude,
      zoomDelta: rs.y,
      panX: rs.x,
      panY: -rs.y,
      sprint,
      blockHeld: rtHeld,
      edges,
    };
  }

  public pollBrowser(): GamepadPollResult {
    try {
      const pads = typeof navigator !== 'undefined' ? navigator.getGamepads?.() : null;
      if (!pads) return this.sampleFromPad(null);
      let firstConnected: Gamepad | null = null;
      for (let i = 0; i < pads.length; i++) {
        const p = pads[i];
        if (p && p.connected) {
          firstConnected = p;
          break;
        }
      }
      return this.sampleFromPad(firstConnected);
    } catch {
      return this.sampleFromPad(null);
    }
  }
}

export function triggerGamepadRumble(strong: number, durationMs: number): void {
  try {
    const pads = typeof navigator !== 'undefined' ? navigator.getGamepads?.() : null;
    if (!pads) return;
    for (let i = 0; i < pads.length; i++) {
      const p = pads[i] as (Gamepad & {
        vibrationActuator?: {
          playEffect?: (
            type: string,
            params: { duration: number; strongMagnitude: number; weakMagnitude: number }
          ) => Promise<void>;
        };
      }) | null;
      if (p?.connected && p.vibrationActuator?.playEffect) {
        void p.vibrationActuator.playEffect('dual-rumble', {
          duration: durationMs,
          strongMagnitude: Math.min(1, Math.max(0, strong)),
          weakMagnitude: Math.min(1, Math.max(0, strong * 0.6)),
        });
        break;
      }
    }
  } catch {
    // ignore unsupported vibration API
  }
}

export function triggerTouchHaptic(ms: number = 10): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(ms);
    }
  } catch {
    // ignore blocked vibrate calls
  }
}
