import { useCallback, useEffect, useRef, useState } from 'react';
import {
  CheckSquare,
  ChevronRight,
  Download,
  Gamepad2,
  GitBranch,
  Hammer,
  Keyboard,
  Layers,
  Package,
  Pause,
  Play,
  RotateCcw,
  Sliders,
  Smartphone,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { AnimatorView } from './components/AnimatorView';
import { CatalogView } from './components/CatalogView';
import { PackageView } from './components/PackageView';
import { ChecklistView } from './components/ChecklistView';
import { SettingsView } from './components/SettingsView';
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

function loadConfig(): MovementConfig {
  try {
    const raw = localStorage.getItem(CONFIG_KEY);
    if (!raw) return DEFAULT_CONFIG;
    return { ...DEFAULT_CONFIG, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_CONFIG;
  }
}

function loadCameraSettings(): StudioCameraSettings {
  try {
    const raw = localStorage.getItem(CAMERA_SETTINGS_KEY);
    if (!raw) return DEFAULT_CAMERA_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<StudioCameraSettings>;
    return {
      isoProjection: parsed.isoProjection === 'fake' ? 'fake' : 'true',
      showGizmos: typeof parsed.showGizmos === 'boolean' ? parsed.showGizmos : DEFAULT_CAMERA_SETTINGS.showGizmos,
      timeScale:
        typeof parsed.timeScale === 'number' && [0.25, 0.5, 1.0].includes(parsed.timeScale)
          ? parsed.timeScale
          : DEFAULT_CAMERA_SETTINGS.timeScale,
      transition: {
        ...DEFAULT_TRANSITION_CONFIG,
        ...(parsed.transition ?? {}),
      },
    };
  } catch {
    return DEFAULT_CAMERA_SETTINGS;
  }
}

function loadChecklist(): Record<string, boolean> {
  try {
    const raw = localStorage.getItem(CHECKLIST_KEY);
    return raw ? JSON.parse(raw) : {};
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
  keyHint: string;
  icon: typeof Layers;
}> = [
  { id: 'settings', label: 'Nastavení', keyHint: '1', icon: Sliders },
  { id: 'animator', label: 'Animator', keyHint: '2', icon: GitBranch },
  { id: 'catalog', label: 'Animace', keyHint: '3', icon: Layers },
  { id: 'package', label: 'Balíček', keyHint: '4', icon: Package },
  { id: 'checklist', label: 'Checklist', keyHint: '5', icon: CheckSquare },
];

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
    } finally {
      setDownloading(false);
    }
  }, []);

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
  const DeviceIcon = inputDevice === 'gamepad' ? Gamepad2 : inputDevice === 'touch' ? Smartphone : Keyboard;

  return (
    <div
      className="relative h-screen w-screen overflow-hidden bg-[#141b24] text-white"
      data-game-mode={gameMode}
      data-play-mode={playMode}
      data-active-drawer={activeDrawer}
      data-input-device={inputDevice}
    >
      {/* Always-live full-bleed 3D gameplay canvas & read-only HUD */}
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

      {/* SATISFACTORY-STYLE MAIN MENU OVERLAY (left command rail leaving the live 3D arena open on the right) */}
      {gameMode === 'title' && (
        <div className="pointer-events-none fixed inset-0 z-30 flex flex-col justify-between">
          {/* Measured directional scrims for crisp legibility over live 3D scene */}
          {menuDrawer === 'none' && (
            <>
              <div aria-hidden="true" className="sat-scrim pointer-events-none absolute inset-y-0 left-0 w-[min(680px,78vw)]" />
              <div aria-hidden="true" className="sat-scrim-bottom pointer-events-none absolute inset-x-0 bottom-0 h-28" />
            </>
          )}

          {/* Top utility row */}
          <div className="relative z-10 flex items-center justify-end gap-2 px-6 pt-5 sm:px-10 sm:pt-7">
            <div
              className="hud-surface sat-chamfer-sm pointer-events-auto inline-flex h-10 items-center gap-2 px-3 text-[11px] font-medium text-white/90"
              title="Aktivní vstupní zařízení (přepíná se automaticky)"
              aria-label={`Aktivní zařízení: ${glyphs.deviceLabel}`}
            >
              <DeviceIcon className="h-3.5 w-3.5 text-[#f59e0b]" />
              <span className="font-mono text-[11px] font-medium">{glyphs.deviceLabel}</span>
            </div>
            <button
              type="button"
              onClick={handleToggleMute}
              aria-label={muted ? 'Zapnout zvuk' : 'Vypnout zvuk'}
              className="hud-surface sat-chamfer-sm pointer-events-auto inline-flex h-10 w-10 items-center justify-center text-white transition-colors hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-[#f59e0b]"
            >
              {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
            </button>
          </div>

          {menuDrawer === 'none' && (
            <div className="relative z-10 flex flex-1 flex-col justify-between px-6 pb-6 sm:px-12 sm:pb-8">
              {/* Left-anchored Satisfactory command rail */}
              <div className="pointer-events-auto my-auto flex w-full max-w-[360px] flex-col gap-7">
                {/* Brand Lockup */}
                <div className="flex flex-col gap-3">
                  <div className="flex items-center gap-3">
                    <svg viewBox="0 0 40 40" className="h-10 w-10 shrink-0" aria-hidden="true">
                      <polygon
                        points="6,2 34,2 38,6 38,34 34,38 6,38 2,34 2,6"
                        fill="#141b24"
                        stroke="#f59e0b"
                        strokeWidth="2"
                      />
                      <path
                        d="M20 29 L30 23.5 L20 18 L10 23.5 Z"
                        fill="rgba(245,158,11,0.18)"
                        stroke="#f59e0b"
                        strokeWidth="1.4"
                        strokeLinejoin="round"
                      />
                      <circle cx="20" cy="9.5" r="2.6" fill="#f8fafc" />
                      <path
                        d="M15 16.5 L20 13.5 L25 16.5 M20 13.5 L18.5 21.5 L15 25.5 M18.5 21.5 L23.5 22.8 L25.5 26"
                        stroke="#f8fafc"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        fill="none"
                      />
                    </svg>
                    <div className="text-xs font-medium tracking-wide text-white/75">
                      <span>Unity Humanoid Locomotion</span>
                      <span aria-hidden="true" className="mx-1.5 text-white/35">·</span>
                      <span className="font-mono tabular-nums text-white/65">8 stanovišť</span>
                    </div>
                  </div>

                  <h1 className="font-display text-4xl font-bold leading-[0.98] tracking-tight text-white sm:text-5xl">
                    Movement
                    <br />
                    <span className="text-[#f59e0b]">Animset</span>
                  </h1>

                  <p className="max-w-[330px] text-[13px] leading-relaxed text-white/75">
                    Izometrická 3D testovací aréna s root-motion lokomocí, stavbou gridu a exportem Unity balíčku.
                  </p>
                </div>

                {/* Vertical Satisfactory Menu List */}
                <nav className="flex flex-col gap-1.5" aria-label="Hlavní menu">
                  {/* Primary Play Button (Index 0) */}
                  <button
                    type="button"
                    data-start="true"
                    onMouseEnter={() => setMenuIndex(0)}
                    onClick={() => handleStartMode('game')}
                    className={`sat-chamfer group flex min-h-[48px] w-full items-center justify-between px-5 py-3 text-left font-display text-base font-bold tracking-wide transition-all duration-150 focus-visible:outline-2 focus-visible:outline-white ${
                      menuIndex === 0
                        ? 'translate-x-1 bg-[#f59e0b] text-[#0b0f14] shadow-lg'
                        : 'bg-[#f59e0b]/88 text-[#0b0f14] hover:bg-[#fbbf24]'
                    }`}
                  >
                    <span className="inline-flex items-center gap-3 whitespace-nowrap">
                      <Play className="h-4 w-4 fill-current" />
                      <span>Hrát</span>
                    </span>
                    <ChevronRight
                      className={`h-4 w-4 transition-transform duration-150 ${
                        menuIndex === 0 ? 'translate-x-0.5' : 'opacity-65'
                      }`}
                    />
                  </button>

                  {/* Build Mode (Index 1) */}
                  <button
                    type="button"
                    data-start-build="true"
                    onMouseEnter={() => setMenuIndex(1)}
                    onClick={() => handleStartMode('build')}
                    className={`sat-chamfer-sm group flex min-h-[44px] w-full items-center justify-between px-5 py-2.5 text-left text-sm font-semibold transition-all duration-150 focus-visible:outline-2 focus-visible:outline-[#f59e0b] ${
                      menuIndex === 1
                        ? 'translate-x-1 bg-[#f59e0b] text-[#0b0f14]'
                        : 'bg-[#101721]/82 text-white hover:bg-white/12'
                    }`}
                  >
                    <span className="inline-flex items-center gap-3 whitespace-nowrap">
                      <Hammer className={`h-4 w-4 ${menuIndex === 1 ? 'text-[#0b0f14]' : 'text-[#f59e0b]'}`} />
                      <span>Stavba gridu</span>
                    </span>
                    <ChevronRight
                      className={`h-4 w-4 transition-opacity ${
                        menuIndex === 1 ? 'opacity-100' : 'opacity-0 group-hover:opacity-60'
                      }`}
                    />
                  </button>

                  <div className="my-2 h-px w-full bg-white/12" />

                  {/* Studio Tools & Configuration (Indices 2–6) */}
                  {MENU_DRAWER_TABS.map((tab, i) => {
                    const idx = i + 2;
                    const active = menuIndex === idx;
                    const Icon = tab.icon;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        data-menu-tab={tab.id}
                        onMouseEnter={() => setMenuIndex(idx)}
                        onClick={() => handleOpenMenuDrawer(tab.id)}
                        className={`sat-chamfer-sm group flex min-h-[40px] w-full items-center justify-between px-5 py-2 text-left text-sm font-medium transition-all duration-150 focus-visible:outline-2 focus-visible:outline-[#f59e0b] ${
                          active
                            ? 'translate-x-1 bg-white text-[#0b0f14] font-semibold'
                            : 'bg-[#101721]/68 text-white/88 hover:bg-white/12 hover:text-white'
                        }`}
                      >
                        <span className="inline-flex items-center gap-3 whitespace-nowrap">
                          <Icon className={`h-4 w-4 ${active ? 'text-[#d97706]' : 'text-white/55 group-hover:text-[#f59e0b]'}`} />
                          <span>{tab.label}</span>
                        </span>
                        <span
                          className={`font-mono text-[11px] tabular-nums ${
                            active ? 'text-[#0b0f14]/65' : 'text-white/35'
                          }`}
                        >
                          {tab.keyHint}
                        </span>
                      </button>
                    );
                  })}

                  <div className="my-2 h-px w-full bg-white/12" />

                  {/* Package Export (Index 7) */}
                  <button
                    type="button"
                    onMouseEnter={() => setMenuIndex(7)}
                    onClick={handleDownloadZip}
                    disabled={downloading}
                    className={`sat-chamfer-sm group flex min-h-[40px] w-full items-center justify-between px-5 py-2 text-left text-sm font-medium transition-all duration-150 focus-visible:outline-2 focus-visible:outline-[#f59e0b] disabled:opacity-60 ${
                      menuIndex === 7
                        ? 'translate-x-1 bg-white text-[#0b0f14] font-semibold'
                        : 'bg-[#101721]/68 text-white/80 hover:bg-white/12 hover:text-white'
                    }`}
                  >
                    <span className="inline-flex items-center gap-3 whitespace-nowrap">
                      <Download className={`h-4 w-4 ${menuIndex === 7 ? 'text-[#d97706]' : 'text-white/55'}`} />
                      <span>{downloading ? 'Balím balíček...' : 'Stáhnout .zip'}</span>
                    </span>
                    <ChevronRight
                      className={`h-4 w-4 transition-opacity ${
                        menuIndex === 7 ? 'opacity-100' : 'opacity-0 group-hover:opacity-60'
                      }`}
                    />
                  </button>
                </nav>
              </div>

              {/* Clean bottom hint bar */}
              <div className="flex items-center justify-between gap-4 text-xs text-white/75">
                <span className="font-medium">{glyphs.hintMenu}</span>
                <span className="hidden font-mono text-[11px] text-white/55 tabular-nums sm:inline">
                  Checklist {checklistDone}/9
                </span>
              </div>
            </div>
          )}
        </div>
      )}

      {/* SATISFACTORY-STYLE INDUSTRIAL MODAL DRAWER (Settings, Animator, Catalog, Package, Checklist) */}
      {gameMode === 'title' && menuDrawer !== 'none' && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-black/50 p-4 sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-label="Nastavení a nástroje hlavního menu"
        >
          <div className="sat-panel sat-chamfer flex max-h-[calc(100vh-48px)] w-[min(1220px,95vw)] flex-col overflow-hidden shadow-2xl">
            <div className="flex shrink-0 items-center justify-between gap-4 border-b border-white/12 bg-black/35 px-4 sm:px-6">
              <div className="flex items-center gap-1 overflow-x-auto">
                {MENU_DRAWER_TABS.map((tab) => {
                  const active = menuDrawer === tab.id;
                  const Icon = tab.icon;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setMenuDrawer(tab.id)}
                      className={`relative inline-flex items-center gap-2 px-3.5 py-3.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-[#f59e0b] ${
                        active
                          ? 'text-[#f59e0b]'
                          : 'text-white/70 hover:text-white'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      <span>{tab.label}</span>
                      <span className="font-mono text-[10px] opacity-55 tabular-nums">{tab.keyHint}</span>
                      {active && (
                        <span
                          aria-hidden="true"
                          className="absolute right-0 bottom-0 left-0 h-0.5 bg-[#f59e0b]"
                        />
                      )}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => setMenuDrawer('none')}
                aria-label="Zavřít panel a vrátit se do hlavního menu"
                className="sat-chamfer-sm my-2 inline-flex items-center gap-1.5 border border-white/20 bg-white/10 px-3.5 py-1.5 text-xs font-semibold text-white whitespace-nowrap shrink-0 transition-colors hover:bg-[#f59e0b] hover:text-[#0b0f14] hover:border-[#f59e0b]"
              >
                <X className="h-3.5 w-3.5" />
                <span>Zpět do menu</span>
              </button>
            </div>

            <div className="hud-scroll flex-1 overflow-y-auto p-4 sm:p-6">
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

      {/* IN-GAME MINIMAL NON-EDITABLE UTILITY ICONS (Active in Playing mode only) */}
      {gameMode === 'playing' && (
        <div className="pointer-events-none fixed top-4 right-4 z-30 flex items-center gap-1.5">
          <div
            className="hud-surface inline-flex h-10 items-center gap-1.5 rounded-lg px-2.5 text-[11px] font-medium text-white/90 shadow-lg"
            title={`Aktivní vstup: ${glyphs.deviceLabel} (automatické přepínání)`}
            aria-label={`Aktivní zařízení: ${glyphs.deviceLabel}`}
          >
            <DeviceIcon className="h-3.5 w-3.5 text-[#fbbf24]" />
            <span className="hidden font-mono text-[10px] font-semibold uppercase tracking-wider sm:inline">
              {glyphs.deviceLabel}
            </span>
          </div>
          <div className="hud-surface pointer-events-auto flex items-center gap-0.5 rounded-lg p-1 shadow-lg">
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                handleToggleMute();
              }}
              title={muted ? 'Zapnout zvuk (M)' : 'Vypnout zvuk (M)'}
              aria-label={muted ? 'Zapnout zvuk' : 'Vypnout zvuk'}
              className="inline-flex h-8 w-8 items-center justify-center rounded-md text-white/90 transition-colors hover:bg-white/15 hover:text-white"
            >
              {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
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
                className="inline-flex h-8 w-8 items-center justify-center rounded-md text-white/90 transition-colors hover:bg-white/15 hover:text-white"
              >
                <RotateCcw className="h-4 w-4" />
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
              className="inline-flex h-8 w-8 items-center justify-center rounded-md text-white/90 transition-colors hover:bg-white/15 hover:text-white"
            >
              <Pause className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* Subtle transient toast when switching input device automatically */}
      {deviceToast && (
        <div
          className="pointer-events-none fixed top-16 left-1/2 z-50 -translate-x-1/2"
          role="status"
          aria-live="polite"
        >
          <div className="hud-surface inline-flex items-center gap-2 rounded-lg border border-[#f59e0b]/70 px-3.5 py-1.5 text-xs font-semibold text-white shadow-xl">
            <DeviceIcon className="h-3.5 w-3.5 text-[#fbbf24]" />
            <span>{deviceToast}</span>
          </div>
        </div>
      )}

      {/* PAUSE MODAL */}
      {gameMode === 'paused' && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Pauza"
        >
          <div className="hud-surface w-full max-w-[380px] rounded-2xl border-t-2 border-t-[#f59e0b] p-6 text-center shadow-2xl">
            <h2 className="font-display text-2xl font-bold text-white">Pauza</h2>
            <p className="mt-1 text-xs text-white/70">
              {playMode === 'build'
                ? 'Režim stavby gridu je pozastaven.'
                : 'Nastavení a nástroje najdete v hlavním menu.'}
            </p>

            <div className="mt-5 grid grid-cols-3 gap-2 rounded-xl border border-white/15 bg-black/35 p-3 font-mono tabular-nums">
              <div>
                <div className="text-[10px] text-white/55">Úkoly</div>
                <div className="text-base font-bold text-[#fbbf24]">
                  {hud.completedCount}/{hud.totalStations}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-white/55">Čas</div>
                <div className="text-base font-bold text-white">{formatTime(hud.courseTimer)}</div>
              </div>
              <div>
                <div className="text-[10px] text-white/55">Checklist</div>
                <div className="text-base font-bold text-white">{checklistDone}/9</div>
              </div>
            </div>

            <div className="mt-5 flex flex-col gap-2">
              <button
                type="button"
                onClick={handleTogglePause}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#f59e0b] px-4 py-2.5 text-sm font-bold text-black hover:bg-[#fbbf24]"
              >
                <Play className="h-4 w-4 fill-current" />
                Pokračovat
              </button>
              {playMode === 'game' && (
                <button
                  type="button"
                  onClick={handleRestart}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-white/25 bg-white/10 px-4 py-2 text-xs font-semibold text-white hover:bg-white/20"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Restartovat trasu
                </button>
              )}
              <button
                type="button"
                onClick={handleReturnToMenu}
                className="w-full rounded-lg border border-white/15 bg-white/[0.06] px-4 py-2 text-xs font-semibold text-white/90 hover:bg-white/15 hover:text-white"
              >
                Hlavní menu
              </button>
            </div>
          </div>
        </div>
      )}

      {/* VICTORY MODAL (All 8/8 stations completed) */}
      {gameMode === 'victory' && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Trasa dokončena"
        >
          <div className="hud-surface w-full max-w-[420px] rounded-2xl border-t-2 border-t-[#38bdf8] p-6 text-center shadow-2xl">
            <div className="font-mono text-xs font-semibold tracking-wider text-[#7dd3fc] uppercase">
              8 / 8 stanovišť ověřeno
            </div>
            <h2 className="mt-1 font-display text-2xl font-bold text-white">
              Demo trasa dokončena
            </h2>
            <p className="mt-1.5 text-xs text-white/75">
              Všechny interakce, terénní prvky i soubojový trenažér byly úspěšně otestovány.
            </p>

            <div className="mt-5 grid grid-cols-3 gap-2 rounded-xl border border-white/15 bg-black/35 p-3 font-mono tabular-nums">
              <div>
                <div className="text-[10px] text-white/55">Čas</div>
                <div className="text-base font-bold text-white">{formatTime(hud.courseTimer)}</div>
              </div>
              <div>
                <div className="text-[10px] text-white/55">Stanoviště</div>
                <div className="text-base font-bold text-emerald-300">
                  {hud.completedCount}/{hud.totalStations}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-white/55">Údery</div>
                <div className="text-base font-bold text-[#fbbf24]">{hud.hitCount}</div>
              </div>
            </div>

            <div className="mt-5 flex flex-col gap-2">
              <button
                type="button"
                data-start="true"
                onClick={handleRestart}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#f59e0b] px-4 py-2.5 text-sm font-bold text-black hover:bg-[#fbbf24]"
              >
                <RotateCcw className="h-4 w-4" />
                Hrát znovu
              </button>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setGameMode('playing')}
                  className="rounded-lg border border-white/25 bg-white/10 px-3 py-2 text-xs font-semibold text-white hover:bg-white/20"
                >
                  Pokračovat volně
                </button>
                <button
                  type="button"
                  onClick={handleReturnToMenu}
                  className="rounded-lg border border-white/25 bg-white/10 px-3 py-2 text-xs font-semibold text-white hover:bg-white/20"
                >
                  Hlavní menu
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
