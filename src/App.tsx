import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatorView } from './components/AnimatorView';
import { CatalogView } from './components/CatalogView';
import { PackageView } from './components/PackageView';
import { ChecklistView } from './components/ChecklistView';
import { SettingsView } from './components/SettingsView';
import { SegmentedBar } from './components/SegmentedBar';
import { SandboxViewport } from './scene/SandboxViewport';
import { proceduralAudio } from './scene/audio';
import {
  buildHudSnapshot,
  createInitialState,
  resetState,
  triggerClipPreview,
} from './core/locomotion';
import { DEFAULT_TRANSITION_CONFIG, type MotionBlurQuality } from './core/cameraTransition';
import { downloadUnityPackageZip } from './core/unityPackage';
import {
  createEmptyTouchInput,
  detectGamepadProfile,
  detectInitialInputDevice,
  GamepadPoller,
  getGamepadProfileLabel,
  getInputGlyphs,
  shouldSuppressMouseAfterTouch,
  type GamepadProfile,
  type InputDevice,
  type TouchInputState,
} from './core/inputSystem';
import {
  DEFAULT_CAMERA_SETTINGS,
  DEFAULT_CONFIG,
  type GameMode,
  type HudSnapshot,
  type LocomotionState,
  type MovementConfig,
  type PlayMode,
  type StudioCameraSettings,
  type StudioDrawer,
} from './core/types';

const CONFIG_KEY = 'maclone_config_v2';
const CAMERA_SETTINGS_KEY = 'maclone_cam_settings_v1';
const CHECKLIST_KEY = 'maclone_checklist_v1';

function readFiniteNumber(value: unknown, fallback: number, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

function readText(value: unknown, fallback: string, maxLength = 128): string {
  if (typeof value !== 'string') return fallback;
  const clean = value.replace(/[\x00-\x1F\x7F]/g, '').trim().slice(0, maxLength);
  return clean || fallback;
}

function loadConfig(): MovementConfig {
  try {
    const raw = localStorage.getItem(CONFIG_KEY);
    if (!raw) return { ...DEFAULT_CONFIG };
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== 'object' || Array.isArray(value)) return { ...DEFAULT_CONFIG };
    const saved = value as Partial<MovementConfig>;

    return {
      walkSpeed: readFiniteNumber(saved.walkSpeed, DEFAULT_CONFIG.walkSpeed, 0.8, 4.0),
      runSpeed: readFiniteNumber(saved.runSpeed, DEFAULT_CONFIG.runSpeed, 3.0, 8.5),
      crouchSpeed: readFiniteNumber(saved.crouchSpeed, DEFAULT_CONFIG.crouchSpeed, 0.5, 2.5),
      rotationSpeed: readFiniteNumber(saved.rotationSpeed, DEFAULT_CONFIG.rotationSpeed, 4, 24),
      gravity: readFiniteNumber(saved.gravity, DEFAULT_CONFIG.gravity, -35, -8),
      jumpHeight: readFiniteNumber(saved.jumpHeight, DEFAULT_CONFIG.jumpHeight, 0.5, 2.6),
      rayLength: readFiniteNumber(saved.rayLength, DEFAULT_CONFIG.rayLength, 0.05, 1.5),
      sphereRadius: readFiniteNumber(saved.sphereRadius, DEFAULT_CONFIG.sphereRadius, 0.05, 0.75),
      interactRange: readFiniteNumber(saved.interactRange, DEFAULT_CONFIG.interactRange, 0.5, 6),
      applyRootMotion:
        typeof saved.applyRootMotion === 'boolean' ? saved.applyRootMotion : DEFAULT_CONFIG.applyRootMotion,
      transitionDuration: readFiniteNumber(
        saved.transitionDuration,
        DEFAULT_CONFIG.transitionDuration,
        0.05,
        1
      ),
      packageName: readText(saved.packageName, DEFAULT_CONFIG.packageName, 100),
      packageVersion: readText(saved.packageVersion, DEFAULT_CONFIG.packageVersion, 32),
      displayName: readText(saved.displayName, DEFAULT_CONFIG.displayName, 100),
      authorName: readText(saved.authorName, DEFAULT_CONFIG.authorName, 100),
      unityVersion:
        saved.unityVersion === '2021.3' || saved.unityVersion === '2022.3' || saved.unityVersion === '6000.0'
          ? saved.unityVersion
          : DEFAULT_CONFIG.unityVersion,
    };
  } catch {
    return { ...DEFAULT_CONFIG };
  }
}

function loadCameraSettings(): StudioCameraSettings {
  try {
    const raw = localStorage.getItem(CAMERA_SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_CAMERA_SETTINGS, transition: { ...DEFAULT_TRANSITION_CONFIG } };
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      return { ...DEFAULT_CAMERA_SETTINGS, transition: { ...DEFAULT_TRANSITION_CONFIG } };
    }
    const saved = value as Partial<StudioCameraSettings>;
    const rawTransition = saved.transition;
    const transition =
      rawTransition && typeof rawTransition === 'object' && !Array.isArray(rawTransition)
        ? (rawTransition as Partial<typeof DEFAULT_TRANSITION_CONFIG>)
        : {};
    const frameBudgetMs = readFiniteNumber(
      transition.frameBudgetMs,
      DEFAULT_TRANSITION_CONFIG.frameBudgetMs,
      8,
      60
    );

    return {
      isoProjection: saved.isoProjection === 'fake' ? 'fake' : 'true',
      showGizmos:
        typeof saved.showGizmos === 'boolean' ? saved.showGizmos : DEFAULT_CAMERA_SETTINGS.showGizmos,
      timeScale:
        typeof saved.timeScale === 'number' && [0.25, 0.5, 1.0].includes(saved.timeScale)
          ? saved.timeScale
          : DEFAULT_CAMERA_SETTINGS.timeScale,
      transition: {
        duration: readFiniteNumber(transition.duration, DEFAULT_TRANSITION_CONFIG.duration, 0.05, 1),
        blurScale: readFiniteNumber(transition.blurScale, DEFAULT_TRANSITION_CONFIG.blurScale, 1, 30),
        blurMax: readFiniteNumber(transition.blurMax, DEFAULT_TRANSITION_CONFIG.blurMax, 0, 1),
        blurResponse: readFiniteNumber(
          transition.blurResponse,
          DEFAULT_TRANSITION_CONFIG.blurResponse,
          1,
          30
        ),
        blurEnabled:
          typeof transition.blurEnabled === 'boolean'
            ? transition.blurEnabled
            : DEFAULT_TRANSITION_CONFIG.blurEnabled,
        frameBudgetMs,
        lowEndFrameMs: readFiniteNumber(
          transition.lowEndFrameMs,
          DEFAULT_TRANSITION_CONFIG.lowEndFrameMs,
          frameBudgetMs + 1,
          120
        ),
      },
    };
  } catch {
    return { ...DEFAULT_CAMERA_SETTINGS, transition: { ...DEFAULT_TRANSITION_CONFIG } };
  }
}

function loadChecklist(): Record<string, boolean> {
  try {
    const raw = localStorage.getItem(CHECKLIST_KEY);
    if (!raw) return {};
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
    return Object.fromEntries(
      Object.entries(value).filter(([key, checked]) => key.length > 0 && typeof checked === 'boolean')
    );
  } catch {
    return {};
  }
}

function getInitialGameMode(): GameMode {
  if (typeof window !== 'undefined') {
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') return 'playing';
  }
  return 'title';
}

function formatTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, '0')}`;
}

const MENU_DRAWER_TABS: Array<{
  id: Exclude<StudioDrawer, 'none'>;
  label: string;
  dosName: string;
  tag: string;
  keyHint: string;
}> = [
  { id: 'settings', label: 'Nastavení', dosName: 'nastavení.cfg', tag: '--VĚC->', keyHint: '1' },
  { id: 'animator', label: 'Animator', dosName: 'animator.sys', tag: '--VĚC->', keyHint: '2' },
  { id: 'catalog', label: 'Animace', dosName: 'animace.lib', tag: '>ADRESÁŘ<', keyHint: '3' },
  { id: 'package', label: 'Balíček', dosName: 'balíček.zip', tag: '--VĚC->', keyHint: '4' },
  { id: 'checklist', label: 'Checklist', dosName: 'checklist.txt', tag: '--VĚC->', keyHint: '5' },
];

const CZ_DAYS = ['Ne', 'Po', 'Út', 'St', 'Čt', 'Pá', 'So'];

function useLiveClock(): { time: string; date: string } {
  const format = () => {
    const now = new Date();
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    const yyyy = now.getFullYear();
    const mo = String(now.getMonth() + 1).padStart(2, '0');
    const dd = String(now.getDate()).padStart(2, '0');
    return {
      time: `${hh}:${mm}`,
      date: `${CZ_DAYS[now.getDay()]} ${yyyy}.${mo}.${dd}`,
    };
  };
  const [clock, setClock] = useState(format);
  useEffect(() => {
    const id = window.setInterval(() => setClock(format()), 30000);
    return () => window.clearInterval(id);
  }, []);
  return clock;
}

export default function App() {
  const [gameMode, setGameMode] = useState<GameMode>(getInitialGameMode);
  const [playMode, setPlayMode] = useState<PlayMode>('game');
  const [menuDrawer, setMenuDrawer] = useState<StudioDrawer>('none');
  const [config, setConfig] = useState<MovementConfig>(loadConfig);
  const [cameraSettings, setCameraSettings] = useState<StudioCameraSettings>(loadCameraSettings);
  const [blurTier, setBlurTier] = useState<MotionBlurQuality>('Full');
  const [checklist, setChecklist] = useState<Record<string, boolean>>(loadChecklist);
  const [downloading, setDownloading] = useState(false);
  const [muted, setMuted] = useState(false);
  const [resetToken, setResetToken] = useState(0);
  const [menuIndex, setMenuIndex] = useState(0);
  const [inputDevice, setInputDevice] = useState<InputDevice>(detectInitialInputDevice);
  const [gamepadProfile, setGamepadProfile] = useState<GamepadProfile>('generic');
  const [gamepadConnected, setGamepadConnected] = useState(false);
  const [gamepadName, setGamepadName] = useState<string | null>(null);
  const [deviceToast, setDeviceToast] = useState<string | null>(null);

  const simRef = useRef<LocomotionState>(createInitialState());
  const configRef = useRef<MovementConfig>(config);
  const cameraSettingsRef = useRef<StudioCameraSettings>(cameraSettings);
  const gamepadPollerRef = useRef<GamepadPoller>(new GamepadPoller());
  const touchInputRef = useRef<TouchInputState>(createEmptyTouchInput());
  const inputDeviceRef = useRef<InputDevice>(inputDevice);
  const lastTouchMsRef = useRef<number>(0);
  const lastMousePosRef = useRef<{ x: number; y: number } | null>(null);
  const deviceToastTimerRef = useRef<number | null>(null);
  const [hud, setHud] = useState<HudSnapshot>(() => buildHudSnapshot(simRef.current));

  const showDeviceToast = useCallback((msg: string) => {
    setDeviceToast(msg);
    if (deviceToastTimerRef.current) window.clearTimeout(deviceToastTimerRef.current);
    deviceToastTimerRef.current = window.setTimeout(() => setDeviceToast(null), 1800);
  }, []);

  const switchInputDevice = useCallback(
    (next: InputDevice, gpProfile?: GamepadProfile, gpId?: string | null) => {
      if (gpProfile) {
        setGamepadProfile((prev) => (prev === gpProfile ? prev : gpProfile));
      }
      if (gpId !== undefined) {
        setGamepadName(gpId);
      }
      if (inputDeviceRef.current !== next) {
        inputDeviceRef.current = next;
        setInputDevice(next);
        const label =
          next === 'gamepad'
            ? `Gamepad (${getGamepadProfileLabel(gpProfile ?? 'generic')})`
            : next === 'touch'
              ? 'Dotykové ovládání'
              : 'Klávesnice a myš';
        showDeviceToast(`Vstup: ${label}`);
      }
    },
    [showDeviceToast]
  );

  const handleGamepadActivity = useCallback(
    (profile: GamepadProfile, name: string | null) => {
      setGamepadConnected(true);
      switchInputDevice('gamepad', profile, name);
    },
    [switchInputDevice]
  );

  // Mirror state machine & active input device to document.body.dataset
  useEffect(() => {
    document.body.dataset.state = gameMode === 'victory' ? 'gameover' : gameMode;
    document.body.dataset.playMode = playMode;
  }, [gameMode, playMode]);

  useEffect(() => {
    inputDeviceRef.current = inputDevice;
    document.body.dataset.inputDevice = inputDevice;
    document.body.dataset.gamepadProfile = gamepadProfile;
  }, [inputDevice, gamepadProfile]);

  useEffect(() => {
    return () => {
      if (deviceToastTimerRef.current) window.clearTimeout(deviceToastTimerRef.current);
    };
  }, []);

  useEffect(() => {
    configRef.current = config;
    try {
      localStorage.setItem(CONFIG_KEY, JSON.stringify(config));
    } catch {
      // ignore storage quota errors
    }
  }, [config]);

  useEffect(() => {
    cameraSettingsRef.current = cameraSettings;
    try {
      localStorage.setItem(CAMERA_SETTINGS_KEY, JSON.stringify(cameraSettings));
    } catch {
      // ignore storage quota errors
    }
  }, [cameraSettings]);

  useEffect(() => {
    try {
      localStorage.setItem(CHECKLIST_KEY, JSON.stringify(checklist));
    } catch {
      // ignore storage quota errors
    }
  }, [checklist]);

  const handleStartMode = useCallback(
    (mode: PlayMode) => {
      proceduralAudio.unlock();
      if (gameMode === 'victory') {
        resetState(simRef.current);
        setResetToken((n) => n + 1);
        setHud(buildHudSnapshot(simRef.current));
      }
      setPlayMode(mode);
      setMenuDrawer('none');
      setGameMode('playing');
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
    },
    [gameMode]
  );

  const handleReturnToMenu = useCallback(() => {
    setMenuDrawer('none');
    setGameMode('title');
  }, []);

  const handleRestart = useCallback(() => {
    proceduralAudio.unlock();
    resetState(simRef.current);
    setResetToken((n) => n + 1);
    setMenuDrawer('none');
    setGameMode('playing');
    setHud(buildHudSnapshot(simRef.current));
  }, []);

  const handleTogglePause = useCallback(() => {
    setMenuDrawer('none');
    setGameMode((prev) => (prev === 'playing' ? 'paused' : prev === 'paused' ? 'playing' : prev));
  }, []);

  const handleToggleMute = useCallback(() => {
    proceduralAudio.unlock();
    setMuted(proceduralAudio.toggleMute());
  }, []);

  const handleUpdateConfig = useCallback((patch: Partial<MovementConfig>) => {
    setConfig((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleUpdateCameraSettings = useCallback((patch: Partial<StudioCameraSettings>) => {
    setCameraSettings((prev) => ({
      ...prev,
      ...patch,
      transition: patch.transition ? { ...prev.transition, ...patch.transition } : prev.transition,
    }));
  }, []);

  const handleDownloadZip = useCallback(async () => {
    setDownloading(true);
    try {
      await downloadUnityPackageZip(configRef.current);
    } catch (error) {
      console.error('[JUP] Unity package export failed.', error);
      showDeviceToast('EXPORT ERROR · Zkus to znovu');
    } finally {
      setDownloading(false);
    }
  }, [showDeviceToast]);

  const handlePlayIn3D = useCallback((clipId: string) => {
    proceduralAudio.unlock();
    triggerClipPreview(simRef.current, clipId, configRef.current);
    setHud(buildHudSnapshot(simRef.current));
    setPlayMode('game');
    setMenuDrawer('none');
    setGameMode('playing');
  }, []);

  const handleTriggerClip = useCallback((clipId: string) => {
    proceduralAudio.unlock();
    triggerClipPreview(simRef.current, clipId, configRef.current);
    setHud(buildHudSnapshot(simRef.current));
  }, []);

  const handleToggleChecklist = useCallback((id: string) => {
    setChecklist((prev) => ({ ...prev, [id]: !prev[id] }));
  }, []);

  const handleResetChecklist = useCallback(() => {
    setChecklist({});
  }, []);

  const handleOpenMenuDrawer = useCallback((drawer: Exclude<StudioDrawer, 'none'>) => {
    proceduralAudio.unlock();
    setMenuDrawer((prev) => (prev === drawer ? 'none' : drawer));
  }, []);

  const handleAllStationsCompleted = useCallback(() => {
    setMenuDrawer('none');
    setGameMode('victory');
    setHud(buildHudSnapshot(simRef.current));
  }, []);

  const executeMenuIndex = useCallback(
    (idx: number) => {
      switch (idx) {
        case 0:
          handleStartMode('game');
          break;
        case 1:
          handleStartMode('build');
          break;
        case 2:
          handleOpenMenuDrawer('settings');
          break;
        case 3:
          handleOpenMenuDrawer('animator');
          break;
        case 4:
          handleOpenMenuDrawer('catalog');
          break;
        case 5:
          handleOpenMenuDrawer('package');
          break;
        case 6:
          handleOpenMenuDrawer('checklist');
          break;
        case 7:
          void handleDownloadZip();
          break;
      }
    },
    [handleStartMode, handleOpenMenuDrawer, handleDownloadZip]
  );

  // Global keyboard shortcuts (editing drawers strictly scoped to Main Menu!)
  useEffect(() => {
    const MENU_ITEM_COUNT = 8;
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        if (e.key === 'Escape' && gameMode === 'title') {
          setMenuDrawer('none');
        }
        return;
      }

      if (gameMode === 'title') {
        if (e.key === 'Escape' && menuDrawer !== 'none') {
          e.preventDefault();
          setMenuDrawer('none');
          return;
        }
        if (menuDrawer === 'none') {
          if (e.code === 'ArrowDown' || e.key === 's' || e.key === 'S') {
            e.preventDefault();
            setMenuIndex((prev) => (prev + 1) % MENU_ITEM_COUNT);
            return;
          }
          if (e.code === 'ArrowUp' || e.key === 'w' || e.key === 'W') {
            e.preventDefault();
            setMenuIndex((prev) => (prev - 1 + MENU_ITEM_COUNT) % MENU_ITEM_COUNT);
            return;
          }
          if (e.code === 'Enter' || e.code === 'Space') {
            e.preventDefault();
            executeMenuIndex(menuIndex);
            return;
          }
        }
        if (e.key === '1') handleOpenMenuDrawer('settings');
        if (e.key === '2') handleOpenMenuDrawer('animator');
        if (e.key === '3') handleOpenMenuDrawer('catalog');
        if (e.key === '4') handleOpenMenuDrawer('package');
        if (e.key === '5') handleOpenMenuDrawer('checklist');
        if (e.key === 'm' || e.key === 'M') handleToggleMute();
        return;
      }

      if (e.key === 'Escape' || e.key === 'p' || e.key === 'P') {
        if (gameMode === 'playing' || gameMode === 'paused') {
          e.preventDefault();
          handleTogglePause();
        }
        return;
      }

      if (e.key === 'm' || e.key === 'M') {
        handleToggleMute();
        return;
      }

      if (gameMode === 'playing' && playMode === 'game' && (e.key === 'r' || e.key === 'R')) {
        handleRestart();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    gameMode,
    playMode,
    menuDrawer,
    menuIndex,
    executeMenuIndex,
    handleOpenMenuDrawer,
    handleTogglePause,
    handleToggleMute,
    handleRestart,
  ]);

  // Global automatic input device detection (Keyboard/Mouse vs Touch vs Gamepad connect/disconnect)
  useEffect(() => {
    const onKeyDetect = () => {
      switchInputDevice('kbm');
    };
    const onPointerDownDetect = (e: PointerEvent) => {
      if (e.pointerType === 'touch') {
        lastTouchMsRef.current = performance.now();
        switchInputDevice('touch');
      } else if (e.pointerType === 'mouse' && !shouldSuppressMouseAfterTouch(performance.now(), lastTouchMsRef.current)) {
        switchInputDevice('kbm');
      }
    };
    const onPointerMoveDetect = (e: PointerEvent) => {
      if (e.pointerType === 'touch') {
        lastTouchMsRef.current = performance.now();
        switchInputDevice('touch');
      } else if (e.pointerType === 'mouse' && !shouldSuppressMouseAfterTouch(performance.now(), lastTouchMsRef.current)) {
        const last = lastMousePosRef.current;
        if (!last) {
          lastMousePosRef.current = { x: e.clientX, y: e.clientY };
          return;
        }
        if (Math.hypot(e.clientX - last.x, e.clientY - last.y) >= 8) {
          lastMousePosRef.current = { x: e.clientX, y: e.clientY };
          switchInputDevice('kbm');
        }
      }
    };
    const onTouchStartDetect = () => {
      lastTouchMsRef.current = performance.now();
      switchInputDevice('touch');
    };
    const onWheelDetect = () => {
      if (!shouldSuppressMouseAfterTouch(performance.now(), lastTouchMsRef.current)) {
        switchInputDevice('kbm');
      }
    };
    const onGpConnect = (e: GamepadEvent) => {
      const prof = detectGamepadProfile(e.gamepad.id);
      setGamepadConnected(true);
      setGamepadProfile(prof);
      setGamepadName(e.gamepad.id);
      showDeviceToast(`Gamepad připojen (${getGamepadProfileLabel(prof)})`);
    };
    const onGpDisconnect = () => {
      setGamepadConnected(false);
      setGamepadName(null);
      if (inputDeviceRef.current === 'gamepad') {
        switchInputDevice(detectInitialInputDevice());
      } else {
        showDeviceToast('Gamepad odpojen');
      }
    };

    window.addEventListener('keydown', onKeyDetect, { passive: true });
    window.addEventListener('pointerdown', onPointerDownDetect, { passive: true });
    window.addEventListener('pointermove', onPointerMoveDetect, { passive: true });
    window.addEventListener('touchstart', onTouchStartDetect, { passive: true });
    window.addEventListener('wheel', onWheelDetect, { passive: true });
    window.addEventListener('gamepadconnected', onGpConnect);
    window.addEventListener('gamepaddisconnected', onGpDisconnect);
    return () => {
      window.removeEventListener('keydown', onKeyDetect);
      window.removeEventListener('pointerdown', onPointerDownDetect);
      window.removeEventListener('pointermove', onPointerMoveDetect);
      window.removeEventListener('touchstart', onTouchStartDetect);
      window.removeEventListener('wheel', onWheelDetect);
      window.removeEventListener('gamepadconnected', onGpConnect);
      window.removeEventListener('gamepaddisconnected', onGpDisconnect);
    };
  }, [switchInputDevice, showDeviceToast]);

  // Gamepad polling while in Title / Paused / Victory (during Playing, SandboxViewport polls once per frame)
  useEffect(() => {
    if (gameMode === 'playing') return;
    let rafId = 0;
    const poll = () => {
      const gp = gamepadPollerRef.current.pollBrowser();
      if (gp.active) {
        handleGamepadActivity(gp.profile, gp.id);
      }
      if (gp.connected) {
        if (gp.edges.mutePressed) {
          handleToggleMute();
        }
        if (gameMode === 'title') {
          if (menuDrawer === 'none') {
            if (gp.edges.navDownPressed) {
              setMenuIndex((prev) => (prev + 1) % 8);
            } else if (gp.edges.navUpPressed) {
              setMenuIndex((prev) => (prev - 1 + 8) % 8);
            } else if (gp.edges.pausePressed) {
              handleStartMode('game');
            } else if (gp.edges.confirmPressed) {
              executeMenuIndex(menuIndex);
            } else if (gp.edges.tabNextPressed) {
              setMenuDrawer(MENU_DRAWER_TABS[0].id);
            } else if (gp.edges.tabPrevPressed) {
              setMenuDrawer(MENU_DRAWER_TABS[MENU_DRAWER_TABS.length - 1].id);
            }
          } else {
            if (gp.edges.backPressed) {
              setMenuDrawer('none');
            } else if (gp.edges.tabNextPressed || gp.edges.tabPrevPressed) {
              const curIdx = MENU_DRAWER_TABS.findIndex((t) => t.id === menuDrawer);
              const dir = gp.edges.tabNextPressed ? 1 : -1;
              const nextIdx = (curIdx + dir + MENU_DRAWER_TABS.length) % MENU_DRAWER_TABS.length;
              setMenuDrawer(MENU_DRAWER_TABS[nextIdx].id);
            }
          }
        } else if (gameMode === 'paused') {
          if (gp.edges.confirmPressed || gp.edges.pausePressed || gp.edges.backPressed) {
            handleTogglePause();
          }
        } else if (gameMode === 'victory') {
          if (gp.edges.confirmPressed || gp.edges.pausePressed) {
            handleRestart();
          } else if (gp.edges.backPressed) {
            handleReturnToMenu();
          }
        }
      }
      rafId = requestAnimationFrame(poll);
    };
    rafId = requestAnimationFrame(poll);
    return () => cancelAnimationFrame(rafId);
  }, [
    gameMode,
    menuDrawer,
    menuIndex,
    executeMenuIndex,
    handleGamepadActivity,
    handleToggleMute,
    handleStartMode,
    handleTogglePause,
    handleRestart,
    handleReturnToMenu,
  ]);

  const checklistDone = Object.values(checklist).filter(Boolean).length;
  const activeDrawer = gameMode === 'title' ? menuDrawer : 'none';
  const glyphs = getInputGlyphs(inputDevice, gamepadProfile);
  const shortDeviceTag = inputDevice === 'gamepad' ? 'PAD' : inputDevice === 'touch' ? 'TCH' : 'KBM';
  const liveClock = useLiveClock();
  const dosPath = hud.isIndoor ? 'C:\\RIG\\FPW_INTERIER' : 'C:\\RIG\\ISO_STUDIO';

  const menuEntries: Array<{
    idx: number;
    label: string;
    tag: string;
    dataAttr?: Record<string, string>;
    onClick: () => void;
    disabled?: boolean;
  }> = [
    {
      idx: 0,
      label: 'hrát.exe',
      tag: '--START->',
      dataAttr: { 'data-start': 'true' },
      onClick: () => handleStartMode('game'),
    },
    {
      idx: 1,
      label: 'stavba.exe',
      tag: '--BUILD->',
      dataAttr: { 'data-start-build': 'true' },
      onClick: () => handleStartMode('build'),
    },
    ...MENU_DRAWER_TABS.map((tab, i) => ({
      idx: i + 2,
      label: tab.dosName,
      tag: tab.tag,
      dataAttr: { 'data-menu-tab': tab.id },
      onClick: () => handleOpenMenuDrawer(tab.id),
    })),
    {
      idx: 7,
      label: downloading ? 'balím.zip' : 'export.bat',
      tag: '--ZIP-->',
      onClick: () => void handleDownloadZip(),
      disabled: downloading,
    },
  ];

  return (
    <div
      className="relative h-screen w-screen overflow-hidden bg-black text-[#f2f2ef] font-mono"
      data-game-mode={gameMode}
      data-play-mode={playMode}
      data-active-drawer={activeDrawer}
      data-input-device={inputDevice}
    >
      {/* Always-live full-bleed 3D gameplay canvas */}
      <SandboxViewport
        simRef={simRef}
        configRef={configRef}
        cameraSettings={cameraSettings}
        cameraSettingsRef={cameraSettingsRef}
        hud={hud}
        onHudUpdate={setHud}
        gameMode={gameMode}
        playMode={playMode}
        studioDrawer={activeDrawer}
        inputDevice={inputDevice}
        gamepadProfile={gamepadProfile}
        gamepadPollerRef={gamepadPollerRef}
        touchInputRef={touchInputRef}
        onGamepadActivity={handleGamepadActivity}
        onTogglePause={handleTogglePause}
        onToggleMute={handleToggleMute}
        onBlurTierChange={setBlurTier}
        onAllStationsCompleted={handleAllStationsCompleted}
        resetToken={resetToken}
      />

      {/* Very light scanlines (pointer-events-none) */}
      <div aria-hidden="true" className="crt-scanlines pointer-events-none fixed inset-0 z-15 opacity-10" />

      {/* MAIN MENU — Czech DOS / Norton Commander dual-column wireframe panel + keycap utility buttons */}
      {gameMode === 'title' && (
        <div className="pointer-events-none fixed inset-0 z-30 flex flex-col justify-between">
          {menuDrawer === 'none' && (
            <div aria-hidden="true" className="crt-scrim pointer-events-none absolute inset-y-0 left-0 w-[min(560px,78vw)]" />
          )}

          {/* Top Utility Keycaps */}
          <div className="relative z-10 flex items-center justify-end gap-2 px-5 pt-4 sm:px-7 sm:pt-5">
            <div
              className="keycap pointer-events-auto inline-flex h-9 items-center px-3 text-[11px] tracking-wider tabular-nums"
              title="Aktivní vstupní zařízení (přepíná se automaticky)"
              aria-label={`Aktivní zařízení: ${glyphs.deviceLabel}`}
            >
              {shortDeviceTag} · {glyphs.deviceLabel.toUpperCase()}
            </div>
            <button
              type="button"
              onClick={handleToggleMute}
              aria-label={muted ? 'Zapnout zvuk' : 'Vypnout zvuk'}
              className={`pointer-events-auto inline-flex h-9 items-center px-3 text-[11px] tracking-wider focus-visible:outline-2 focus-visible:outline-[#f59e0b] ${
                muted ? 'keycap-red' : 'keycap'
              }`}
            >
              {muted ? 'SFX OFF' : 'SFX ON'}
            </button>
          </div>

          {menuDrawer === 'none' && (
            <div className="relative z-10 flex flex-1 flex-col justify-between px-5 pb-4 sm:px-7 sm:pb-5">
              {/* Left-anchored DOS / Norton Commander Wireframe Window */}
              <div className="pointer-events-auto relative my-auto w-full max-w-[390px] bg-black/94 text-[#f2f2ef] shadow-2xl">
                {/* Outer border with inline top-right clock & bottom-center date */}
                <div className="relative border border-[#f2f2ef]">
                  {/* Top inline clock cutout */}
                  <span className="absolute -top-[10px] right-3 bg-black px-1.5 text-[13px] font-bold tracking-wider text-white tabular-nums">
                    {liveClock.time}
                  </span>

                  {/* Two-column DOS directory list */}
                  <nav
                    className="grid grid-cols-[1.45fr_0.95fr] border-b border-[#f2f2ef] pt-2"
                    aria-label="Hlavní menu"
                  >
                    <div className="flex flex-col border-r border-[#f2f2ef] px-2 pb-3 pt-1">
                      {menuEntries.map((item) => {
                        const active = menuIndex === item.idx;
                        return (
                          <button
                            key={item.idx}
                            type="button"
                            disabled={item.disabled}
                            onMouseEnter={() => setMenuIndex(item.idx)}
                            onClick={item.onClick}
                            {...(item.dataAttr ?? {})}
                            className={`flex h-[28px] w-full items-center px-1.5 text-left text-[13px] whitespace-nowrap focus-visible:outline-1 focus-visible:outline-[#f59e0b] disabled:opacity-50 ${
                              active ? 'nc-selected' : 'text-[#f2f2ef] hover:bg-[#f59e0b]/25'
                            }`}
                          >
                            {active ? `[${item.label}]` : ` ${item.label}`}
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex flex-col px-2 pb-3 pt-1 text-[13px]">
                      {menuEntries.map((item) => {
                        const active = menuIndex === item.idx;
                        return (
                          <button
                            key={`tag_${item.idx}`}
                            type="button"
                            tabIndex={-1}
                            disabled={item.disabled}
                            onMouseEnter={() => setMenuIndex(item.idx)}
                            onClick={item.onClick}
                            className={`flex h-[28px] w-full items-center justify-center whitespace-nowrap font-medium ${
                              active ? 'text-[#f59e0b] font-bold' : 'text-[#f2f2ef]'
                            }`}
                          >
                            {item.tag}
                          </button>
                        );
                      })}
                    </div>
                  </nav>

                  {/* Middle status telemetry with amber & white segmented block bars */}
                  <div className="space-y-1.5 border-b border-[#f2f2ef] px-3 py-3 text-[13px] leading-snug">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#9a9a94]">Systém:</span>
                      <span className="font-bold text-white">MOVEMENT-RIG v2</span>
                    </div>
                    <div className="flex items-center justify-between gap-2 tabular-nums">
                      <span className="text-[#9a9a94]">Uptime:</span>
                      <span>{formatTime(hud.courseTimer)}</span>
                    </div>
                    <div className="flex items-center justify-between gap-2 pt-0.5">
                      <span className="text-[#f2f2ef]">Úkoly:</span>
                      <SegmentedBar value={hud.completedCount} max={hud.totalStations} segments={14} tone="amber" />
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#f2f2ef]">Seznam:</span>
                      <SegmentedBar value={checklistDone} max={9} segments={14} tone="white" />
                    </div>
                    <div className="mt-2 border-t border-dashed border-[#5c5c57] pt-2 space-y-0.5 text-[12px]">
                      <div>
                        <span className="text-[#9a9a94]">Vstup: </span>
                        <span className="text-white">{glyphs.deviceLabel}</span>
                      </div>
                      <div>
                        <span className="text-[#9a9a94]">Režim: </span>
                        <span className="text-white">
                          {hud.isIndoor ? 'FPW Interiér' : 'ISO 3D + Stavba'}
                        </span>
                      </div>
                      <div>
                        <span className="text-[#9a9a94]">Zvuk:  </span>
                        <span className={muted ? 'text-[#e24a38]' : 'text-[#7ee787]'}>
                          {muted ? 'Ztlumený' : 'Maká'}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Bottom DOS path + inline date cutout */}
                  <div className="px-3 pb-4 pt-2.5 text-[12px] text-white tabular-nums">
                    <span>{dosPath}</span>
                    <span className="crt-cursor ml-1" aria-hidden="true" />
                  </div>

                  <span className="absolute -bottom-[10px] left-1/2 -translate-x-1/2 bg-black px-2 text-[12px] font-bold whitespace-nowrap text-[#f2f2ef] tabular-nums">
                    {liveClock.date}
                  </span>
                </div>
              </div>

              {/* Compact Keycap Hint Strip */}
              <div className="flex flex-wrap items-center gap-2 text-[11px]">
                <span className="nc-panel px-2.5 py-1 text-[#f2f2ef]">{glyphs.hintMenu}</span>
                <span className="keycap-red px-2.5 py-1 text-[10px] tracking-wider">ENTER</span>
              </div>
            </div>
          )}
        </div>
      )}

      {/* DOS WIREFRAME DRAWER MODAL (Settings, Animator, Catalog, Package, Checklist) */}
      {gameMode === 'title' && menuDrawer !== 'none' && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-black/75 p-3 sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-label="Nastavení a nástroje hlavního menu"
        >
          <div className="relative flex max-h-[calc(100vh-36px)] w-[min(1200px,96vw)] flex-col border border-[#f2f2ef] bg-black/96">
            <span className="absolute -top-[10px] right-4 bg-black px-2 text-[12px] font-bold text-[#f2f2ef] tabular-nums">
              {liveClock.time}
            </span>

            <div className="flex shrink-0 items-center justify-between gap-3 border-b border-[#f2f2ef] bg-black px-2 sm:px-3 pt-1">
              <div className="flex items-center gap-0.5 overflow-x-auto pb-1">
                {MENU_DRAWER_TABS.map((tab) => {
                  const active = menuDrawer === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setMenuDrawer(tab.id)}
                      className={`px-3 py-2 text-xs font-bold whitespace-nowrap shrink-0 focus-visible:outline-1 focus-visible:outline-[#f59e0b] ${
                        active ? 'nc-selected' : 'text-[#f2f2ef] hover:bg-[#f59e0b]/25'
                      }`}
                    >
                      {active ? `[${tab.keyHint} ${tab.dosName}]` : `${tab.keyHint} ${tab.label}`}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => setMenuDrawer('none')}
                aria-label="Zavřít panel a vrátit se do hlavního menu"
                className="keycap-red my-1.5 px-3 py-1.5 text-[11px] tracking-wider whitespace-nowrap shrink-0"
              >
                ESC
              </button>
            </div>

            <div className="hud-scroll flex-1 overflow-y-auto p-4 sm:p-5">
              {menuDrawer === 'settings' && (
                <SettingsView
                  config={config}
                  onUpdateConfig={handleUpdateConfig}
                  cameraSettings={cameraSettings}
                  onUpdateCameraSettings={handleUpdateCameraSettings}
                  blurTier={blurTier}
                  inputDevice={inputDevice}
                  gamepadProfile={gamepadProfile}
                  gamepadConnected={gamepadConnected}
                  gamepadName={gamepadName}
                />
              )}

              {menuDrawer === 'animator' && (
                <AnimatorView
                  hud={hud}
                  config={config}
                  onTriggerClip={handleTriggerClip}
                  onOpenSceneWithClip={handlePlayIn3D}
                />
              )}

              {menuDrawer === 'catalog' && (
                <CatalogView activeClipId={hud.activeClipId} onPlayIn3D={handlePlayIn3D} />
              )}

              {menuDrawer === 'package' && (
                <PackageView
                  config={config}
                  onUpdateConfig={handleUpdateConfig}
                  onDownloadZip={handleDownloadZip}
                  downloading={downloading}
                />
              )}

              {menuDrawer === 'checklist' && (
                <ChecklistView
                  checkedIds={checklist}
                  onToggle={handleToggleChecklist}
                  onReset={handleResetChecklist}
                />
              )}
            </div>
          </div>
        </div>
      )}

      {/* IN-GAME RETRO BEIGE & CORAL-RED MECHANICAL KEYCAP UTILITY BUTTONS */}
      {gameMode === 'playing' && (
        <div className="pointer-events-none fixed top-3 right-3 z-30 flex items-center gap-1.5 text-[11px]">
          <div
            className="nc-panel hidden h-9 items-center px-2.5 text-[11px] text-[#f2f2ef] sm:inline-flex"
            title={`Aktivní vstup: ${glyphs.deviceLabel} (automatické přepínání)`}
            aria-label={`Aktivní zařízení: ${glyphs.deviceLabel}`}
          >
            {shortDeviceTag}
          </div>
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              handleToggleMute();
            }}
            title={muted ? 'Zapnout zvuk (M)' : 'Vypnout zvuk (M)'}
            aria-label={muted ? 'Zapnout zvuk' : 'Vypnout zvuk'}
            className={`pointer-events-auto h-9 px-2.5 text-[11px] ${muted ? 'keycap-amber' : 'keycap'}`}
          >
            {muted ? 'MUTE' : 'SFX'}
          </button>
          {playMode === 'game' && (
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                handleRestart();
              }}
              title="Resetovat postavu (R)"
              aria-label="Resetovat hru"
              className="keycap pointer-events-auto h-9 px-2.5 text-[11px]"
            >
              RST
            </button>
          )}
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              handleTogglePause();
            }}
            title="Pauza / Hlavní menu (P / Esc)"
            aria-label="Pauza"
            className="keycap-red pointer-events-auto h-9 px-3 text-[11px] tracking-wider"
          >
            ESC
          </button>
        </div>
      )}

      {/* Transient status notice when input device switches */}
      {deviceToast && (
        <div
          className="pointer-events-none fixed top-14 left-1/2 z-50 -translate-x-1/2"
          role="status"
          aria-live="polite"
        >
          <div className="nc-panel px-3 py-1 text-xs font-bold text-[#f59e0b]">
            [{deviceToast}]
          </div>
        </div>
      )}

      {/* PAUSE MODAL — DOS Wireframe Box + Beige/Red Keycaps */}
      {gameMode === 'paused' && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Pauza"
        >
          <div className="relative w-full max-w-[360px] border border-[#f2f2ef] bg-black/95 p-4 text-left">
            <span className="absolute -top-[10px] right-3 bg-black px-1.5 text-[12px] font-bold text-white tabular-nums">
              {liveClock.time}
            </span>
            <div className="border-b border-[#f2f2ef] pb-2">
              <h2 className="text-lg font-bold tracking-wider text-white">[PAUZA.SYS]</h2>
              <p className="mt-0.5 text-[11px] text-[#9a9a94]">
                {playMode === 'build'
                  ? 'Režim stavby gridu pozastaven.'
                  : 'Nastavení najdete v hlavním menu.'}
              </p>
            </div>

            <div className="my-3.5 space-y-2 text-xs tabular-nums">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#9a9a94]">Úkoly:</span>
                <SegmentedBar value={hud.completedCount} max={hud.totalStations} segments={12} tone="amber" />
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#9a9a94]">Seznam:</span>
                <SegmentedBar value={checklistDone} max={9} segments={12} tone="white" />
              </div>
              <div className="flex justify-between pt-1">
                <span className="text-[#9a9a94]">Čas:</span>
                <span className="font-bold text-white">{formatTime(hud.courseTimer)}</span>
              </div>
            </div>

            <div className="flex flex-col gap-1.5 border-t border-[#f2f2ef] pt-3 text-xs">
              <button
                type="button"
                onClick={handleTogglePause}
                className="keycap-red flex w-full items-center justify-between px-3 py-2 text-left"
              >
                <span>pokračovat.exe</span>
                <span>ENTER</span>
              </button>
              {playMode === 'game' && (
                <button
                  type="button"
                  onClick={handleRestart}
                  className="keycap flex w-full items-center justify-between px-3 py-2 text-left"
                >
                  <span>restart.bat</span>
                  <span>R</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleReturnToMenu}
                className="crt-btn w-full px-3 py-2 text-left font-bold"
              >
                [hlavní_menu.dir]
              </button>
            </div>
          </div>
        </div>
      )}

      {/* VICTORY MODAL — DOS Wireframe Box + Beige/Red Keycaps */}
      {gameMode === 'victory' && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Trasa dokončena"
        >
          <div className="relative w-full max-w-[390px] border border-[#f2f2ef] bg-black/95 p-4 text-left">
            <span className="absolute -top-[10px] right-3 bg-black px-1.5 text-[12px] font-bold text-[#7ee787] tabular-nums">
              OK {hud.completedCount}/{hud.totalStations}
            </span>
            <div className="border-b border-[#f2f2ef] pb-2">
              <h2 className="text-lg font-bold tracking-wider text-white">[TRASA_HOTOVA.EXE]</h2>
              <div className="mt-1.5">
                <SegmentedBar value={hud.completedCount} max={hud.totalStations} segments={18} tone="amber" />
              </div>
            </div>

            <div className="my-3.5 space-y-1.5 text-xs tabular-nums">
              <div className="flex justify-between">
                <span className="text-[#9a9a94]">Čas:</span>
                <span className="font-bold text-white">{formatTime(hud.courseTimer)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#9a9a94]">Stanoviště:</span>
                <span className="font-bold text-[#7ee787]">
                  {hud.completedCount}/{hud.totalStations}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#9a9a94]">Údery:</span>
                <span className="font-bold text-white">{hud.hitCount}</span>
              </div>
            </div>

            <div className="flex flex-col gap-1.5 border-t border-[#f2f2ef] pt-3 text-xs">
              <button
                type="button"
                data-start="true"
                onClick={handleRestart}
                className="keycap-red flex w-full items-center justify-between px-3 py-2 text-left"
              >
                <span>hrát_znovu.exe</span>
                <span>ENTER</span>
              </button>
              <button
                type="button"
                onClick={() => setGameMode('playing')}
                className="keycap w-full px-3 py-2 text-left"
              >
                pokračovat_volně
              </button>
              <button
                type="button"
                onClick={handleReturnToMenu}
                className="crt-btn w-full px-3 py-2 text-left font-bold"
              >
                [hlavní_menu.dir]
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
