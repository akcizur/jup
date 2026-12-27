import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type {
  GameMode,
  HudSnapshot,
  InputSnapshot,
  LocomotionState,
  MovementConfig,
  PlayMode,
  StudioCameraSettings,
  StudioDrawer,
} from '../core/types';
import {
  buildHudSnapshot,
  COURSE,
  getIsometricYawRadians,
  ISOMETRIC_ANGLES,
  screenInputToWorld,
  stepLocomotion,
  triggerInteractable,
  wrapIsoAngleIndex,
} from '../core/locomotion';
import {
  BUILD_ITEMS,
  clampOrthoSize,
  clampPanOffset,
  computeManhattanBeltPath,
  computeZoomToCursorDelta,
  ISO_ORTHO_SIZE_DEFAULT,
  ISO_PROJECTIONS,
  isCellOccupied,
  isOccluderBlockingHero,
  snapToGrid,
  type BuildItemKind,
  type CameraBookmark,
  type GridCell,
  type PlacedBuilding,
  type RectObstacle,
} from '../core/isometricGrid';
import {
  CameraTransitionEngine,
  type MotionBlurQuality,
} from '../core/cameraTransition';
import { ANIMATION_CLIP_MAP } from '../core/catalog';
import { buildDemoCourse } from './demoCourse';
import { createLivingWorldVisuals } from './livingWorldMeshes';
import {
  createInitialLivingWorld,
  stepLivingWorld,
} from '../core/livingWorld';
import { createFactoryBuilderVisuals } from './factoryBuilder';
import { createHumanoidRig } from './humanoidRig';
import { updateHumanoidPose } from './poseAnimator';
import { createContactShadowTexture } from './textures';
import { ParticlePool } from './particles';
import { proceduralAudio } from './audio';
import {
  GamepadPoller,
  getInputGlyphs,
  triggerGamepadRumble,
  type GamepadProfile,
  type InputDevice,
  type TouchInputState,
} from '../core/inputSystem';
import { TouchControls } from '../components/TouchControls';
import { SegmentedBar } from '../components/SegmentedBar';
import { createPs1PostPass } from './ps1Pass';

interface SandboxViewportProps {
  simRef: React.MutableRefObject<LocomotionState>;
  configRef: React.MutableRefObject<MovementConfig>;
  cameraSettings: StudioCameraSettings;
  cameraSettingsRef: React.MutableRefObject<StudioCameraSettings>;
  hud: HudSnapshot;
  onHudUpdate: (snap: HudSnapshot) => void;
  gameMode: GameMode;
  playMode: PlayMode;
  studioDrawer: StudioDrawer;
  inputDevice: InputDevice;
  gamepadProfile: GamepadProfile;
  gamepadPollerRef: React.MutableRefObject<GamepadPoller>;
  touchInputRef: React.MutableRefObject<TouchInputState>;
  onGamepadActivity: (profile: GamepadProfile, name: string | null) => void;
  onTogglePause: () => void;
  onToggleMute: () => void;
  onBlurTierChange?: (tier: MotionBlurQuality) => void;
  onAllStationsCompleted: () => void;
  resetToken: number;
}

const STATE_LABELS: Record<string, string> = {
  Locomotion: 'Lokomoce',
  CrouchBlend: 'Podřep',
  Jump: 'Skok',
  Fall: 'Pád',
  Land: 'Dopad',
  Slide: 'Skluz',
  ClimbLedge: 'Výšvih na římsu',
  GetUp: 'Vstávání',
  Interact: 'Interakce',
  Attack: 'Útok',
  Block: 'Kryt',
  HitReact: 'Zásah',
  Knockdown: 'Sražení',
  Death: 'Vyřazen',
};

const STATIC_BUILD_OBSTACLES: RectObstacle[] = [
  ...COURSE.buildings.map((b) => ({
    xMin: b.xMin - 0.5,
    xMax: b.xMax + 0.5,
    zMin: b.zMin - 0.5,
    zMax: b.zMax + 0.5,
  })),
  {
    xMin: -50,
    xMax: 50,
    zMin: COURSE.road.zMin,
    zMax: COURSE.road.zMax,
  },
];

const BOOKMARKS_STORAGE_KEY = 'mac_iso_bookmarks_v1';

// Scratch vectors & raycaster outside render loop (zero GC)
const _desiredTarget = new THREE.Vector3();
const _currentTarget = new THREE.Vector3();
const _carryWorldPos = new THREE.Vector3();
const _arrowDir = new THREE.Vector3();
const _projVec = new THREE.Vector3();
const _ndcVec = new THREE.Vector2();
const _hitVec = new THREE.Vector3();
const _raycaster = new THREE.Raycaster();
const _groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

const ISO_DISTANCE = 32;

function dampAngleRad(current: number, target: number, lambda: number, dt: number): number {
  let diff = ((target - current + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * (1 - Math.exp(-lambda * dt));
}

function formatTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, '0')}`;
}

function loadBookmarks(): Record<number, CameraBookmark> {
  try {
    const raw = window.localStorage.getItem(BOOKMARKS_STORAGE_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Record<number, CameraBookmark>;
  } catch {
    return {};
  }
}

export const SandboxViewport: React.FC<SandboxViewportProps> = ({
  simRef,
  configRef,
  cameraSettings,
  cameraSettingsRef,
  hud,
  onHudUpdate,
  gameMode,
  playMode,
  studioDrawer,
  inputDevice,
  gamepadProfile,
  gamepadPollerRef,
  touchInputRef,
  onGamepadActivity,
  onTogglePause,
  onToggleMute,
  onBlurTierChange,
  onAllStationsCompleted,
  resetToken,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [isoAngleIndex, setIsoAngleIndex] = useState<0 | 1 | 2 | 3>(0);
  const [orthoSizeDisplay, setOrthoSizeDisplay] = useState<number>(ISO_ORTHO_SIZE_DEFAULT);
  const [contextLost, setContextLost] = useState(false);

  // Factory 2.5D build mode state (active only when launched as playMode === 'build' from Main Menu)
  const buildMode = playMode === 'build' && gameMode === 'playing' && studioDrawer === 'none';
  const [buildItem, setBuildItem] = useState<BuildItemKind>('assembler');
  const [buildRotation, setBuildRotation] = useState<0 | 1 | 2 | 3>(0);
  const [placedBuildings, setPlacedBuildings] = useState<PlacedBuilding[]>([]);
  const [hoverCell, setHoverCell] = useState<GridCell | null>(null);
  const [bookmarks, setBookmarks] = useState<Record<number, CameraBookmark>>(() =>
    typeof window !== 'undefined' ? loadBookmarks() : {}
  );
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const isoAngleIndexRef = useRef<0 | 1 | 2 | 3>(isoAngleIndex);
  const targetOrthoSizeRef = useRef<number>(ISO_ORTHO_SIZE_DEFAULT);
  const panOffsetRef = useRef<GridCell>({ x: 0, z: 0 });
  const targetPanOffsetRef = useRef<GridCell>({ x: 0, z: 0 });
  const blurOverlayRef = useRef<HTMLDivElement | null>(null);
  const lastBlurTierRef = useRef<MotionBlurQuality>('Full');
  const gameModeRef = useRef<GameMode>(gameMode);
  const playModeRef = useRef<PlayMode>(playMode);
  const studioDrawerRef = useRef<StudioDrawer>(studioDrawer);
  const inputDeviceRef = useRef<InputDevice>(inputDevice);
  const buildModeRef = useRef<boolean>(buildMode);
  const buildItemRef = useRef<BuildItemKind>(buildItem);
  const buildRotationRef = useRef<0 | 1 | 2 | 3>(buildRotation);
  const placedBuildingsRef = useRef<PlacedBuilding[]>(placedBuildings);
  const nextBuildingIdRef = useRef<number>(1);
  const onHudUpdateRef = useRef(onHudUpdate);
  const onBlurTierChangeRef = useRef(onBlurTierChange);
  const onAllCompletedRef = useRef(onAllStationsCompleted);
  const onGamepadActivityRef = useRef(onGamepadActivity);
  const onTogglePauseRef = useRef(onTogglePause);
  const onToggleMuteRef = useRef(onToggleMute);
  const victoryFiredRef = useRef(false);
  const lastEventIdRef = useRef(0);
  const toastTimerRef = useRef<number | null>(null);
  const promptBtnRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const pressedKeysRef = useRef<Set<string>>(new Set());
  const pendingActionRef = useRef<{ jump: boolean; interact: boolean; attack: boolean; crouch: boolean }>({
    jump: false,
    interact: false,
    attack: false,
    crouch: false,
  });

  const showToastRef = useRef<(msg: string) => void>(() => {});
  const showToast = (msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastMsg(null), 1600);
  };
  showToastRef.current = showToast;

  useEffect(() => {
    isoAngleIndexRef.current = isoAngleIndex;
    document.body.dataset.isoAngle = String(isoAngleIndex);
  }, [isoAngleIndex]);
  useEffect(() => {
    document.body.dataset.isoProjection = cameraSettings.isoProjection;
  }, [cameraSettings.isoProjection]);
  useEffect(() => {
    buildModeRef.current = buildMode;
    document.body.dataset.buildMode = buildMode ? 'true' : 'false';
    if (!buildMode) {
      setHoverCell(null);
    }
  }, [buildMode]);
  useEffect(() => {
    buildItemRef.current = buildItem;
  }, [buildItem]);
  useEffect(() => {
    buildRotationRef.current = buildRotation;
  }, [buildRotation]);
  useEffect(() => {
    placedBuildingsRef.current = placedBuildings;
    document.body.dataset.placedCount = String(placedBuildings.length);
  }, [placedBuildings]);
  useEffect(() => {
    gameModeRef.current = gameMode;
    if (gameMode === 'playing') {
      pressedKeysRef.current.clear();
    } else if (document.pointerLockElement) {
      try {
        document.exitPointerLock?.();
      } catch {
        // ignore pointer lock restrictions
      }
    }
  }, [gameMode]);
  useEffect(() => {
    playModeRef.current = playMode;
    pressedKeysRef.current.clear();
    targetPanOffsetRef.current = { x: 0, z: 0 };
  }, [playMode]);
  useEffect(() => {
    studioDrawerRef.current = studioDrawer;
    if (studioDrawer !== 'none') {
      pressedKeysRef.current.clear();
    }
  }, [studioDrawer]);
  useEffect(() => {
    inputDeviceRef.current = inputDevice;
  }, [inputDevice]);
  useEffect(() => {
    onHudUpdateRef.current = onHudUpdate;
  }, [onHudUpdate]);
  useEffect(() => {
    onBlurTierChangeRef.current = onBlurTierChange;
  }, [onBlurTierChange]);
  useEffect(() => {
    onAllCompletedRef.current = onAllStationsCompleted;
  }, [onAllStationsCompleted]);
  useEffect(() => {
    onGamepadActivityRef.current = onGamepadActivity;
  }, [onGamepadActivity]);
  useEffect(() => {
    onTogglePauseRef.current = onTogglePause;
  }, [onTogglePause]);
  useEffect(() => {
    onToggleMuteRef.current = onToggleMute;
  }, [onToggleMute]);

  // Reset victory flag when user triggers Restart
  useEffect(() => {
    if (resetToken > 0) {
      victoryFiredRef.current = false;
      lastEventIdRef.current = 0;
      pressedKeysRef.current.clear();
      targetPanOffsetRef.current = { x: 0, z: 0 };
    }
  }, [resetToken]);

  const handleSaveBookmark = (slot: 1 | 2 | 3 | 4) => {
    const bm: CameraBookmark = {
      slot,
      panX: Math.round(targetPanOffsetRef.current.x * 100) / 100,
      panZ: Math.round(targetPanOffsetRef.current.z * 100) / 100,
      isoAngle: isoAngleIndexRef.current,
      orthoSize: Math.round(targetOrthoSizeRef.current * 10) / 10,
    };
    setBookmarks((prev) => {
      const next = { ...prev, [slot]: bm };
      try {
        window.localStorage.setItem(BOOKMARKS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore storage quota errors
      }
      return next;
    });
    showToast(`Záložka kamery ${slot} uložena`);
  };

  const handleRecallBookmark = (slot: 1 | 2 | 3 | 4) => {
    const bm = bookmarks[slot];
    if (!bm) {
      showToast(`Záložka ${slot} je prázdná (Ctrl+${slot} uložit)`);
      return;
    }
    targetPanOffsetRef.current = clampPanOffset(bm.panX, bm.panZ);
    setIsoAngleIndex(bm.isoAngle);
    targetOrthoSizeRef.current = clampOrthoSize(bm.orthoSize);
    setOrthoSizeDisplay(clampOrthoSize(bm.orthoSize));
    showToast(`Záložka kamery ${slot} načtena`);
  };

  const handleFocusHome = () => {
    targetPanOffsetRef.current = { x: 0, z: 0 };
    targetOrthoSizeRef.current = ISO_ORTHO_SIZE_DEFAULT;
    setOrthoSizeDisplay(ISO_ORTHO_SIZE_DEFAULT);
    showToast('Kamera zaměřena na postavu');
  };

  // Global camera/build keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) {
        return;
      }
      if (studioDrawerRef.current !== 'none') return;

      // Bookmarks: Ctrl+1..4 save only in Build mode; Alt+1..4 recall read-only
      if (e.ctrlKey && buildModeRef.current && ['1', '2', '3', '4'].includes(e.key)) {
        e.preventDefault();
        handleSaveBookmark(Number(e.key) as 1 | 2 | 3 | 4);
        return;
      }
      if (e.altKey && ['1', '2', '3', '4'].includes(e.key)) {
        e.preventDefault();
        handleRecallBookmark(Number(e.key) as 1 | 2 | 3 | 4);
        return;
      }

      if (e.key === 'z' || e.key === 'Z' || e.code === 'BracketLeft') {
        if (simRef.current.isIndoor && gameModeRef.current === 'playing') return;
        setIsoAngleIndex((prev) => wrapIsoAngleIndex(prev - 1));
        return;
      }
      if (e.key === 'x' || e.key === 'X' || e.code === 'BracketRight') {
        if (simRef.current.isIndoor && gameModeRef.current === 'playing') return;
        setIsoAngleIndex((prev) => wrapIsoAngleIndex(prev + 1));
        return;
      }
      if (e.code === 'Home') {
        e.preventDefault();
        handleFocusHome();
        return;
      }
      if (gameModeRef.current !== 'playing') return;

      if ((e.key === 'r' || e.key === 'R') && buildModeRef.current) {
        e.preventDefault();
        setBuildRotation((prev) => wrapIsoAngleIndex(prev + 1));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bookmarks]);

  // Mount Three.js renderer & scene once
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = (() => {
      try {
        const probe = document.createElement('canvas').getContext('webgl2');
        if (!probe) return true;
        const ext = probe.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
        const gpu = String(probe.getParameter(param));
        probe.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    const renderer = new THREE.WebGLRenderer({
      antialias: false,
      powerPreference: 'high-performance',
    });
    // Lock crisp low-res PS1 pixel density (zero smoothing / zero AA)
    let currentDpr = 1;
    let dprAdjustCooldown = 0;

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setPixelRatio(currentDpr);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFShadowMap;

    const width = container.clientWidth || window.innerWidth || 1280;
    const height = container.clientHeight || window.innerHeight || 720;
    renderer.setSize(width, height);
    renderer.domElement.style.imageRendering = 'pixelated';
    container.innerHTML = '';
    container.appendChild(renderer.domElement);
    renderer.domElement.setAttribute('data-testid', 'sandbox-canvas');

    const ps1Pass = createPs1PostPass(width, height);

    const handleLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
    };
    const handleRestored = () => setContextLost(false);
    renderer.domElement.addEventListener('webglcontextlost', handleLost);
    renderer.domElement.addEventListener('webglcontextrestored', handleRestored);

    const scene = new THREE.Scene();
    // Winter overcast Eastern-Bloc dusk slate atmosphere with light readable horizon fog
    const bgHex = 0x263342;
    scene.background = new THREE.Color(bgHex);
    scene.fog = new THREE.FogExp2(0x324254, 0.011);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTex = pmrem.fromScene(roomEnv, 0.06).texture;
    scene.environment = envTex;
    roomEnv.dispose();
    pmrem.dispose();

    let currentOrthoSize = targetOrthoSizeRef.current;
    let currentElevation = ISO_PROJECTIONS[cameraSettingsRef.current.isoProjection].elevationRad;
    let currentIsoYaw = getIsometricYawRadians(isoAngleIndexRef.current);
    let lastSnappedIndex = isoAngleIndexRef.current;
    let lastAppliedBlurPx = -1;
    let lastEdgeOpacity = '';
    let lastPromptsHidden = false;
    const promptCache = new Map<string, { sx: number; sy: number; near: boolean; visible: boolean }>();
    const datasetCache = {
      blurTier: '',
      blurIntensity: '',
      avgFrameMs: '',
      isoTransitioning: '',
      snapCount: '',
      orthoSize: '',
    };
    const setDatasetIfChanged = (key: keyof typeof datasetCache, val: string) => {
      if (datasetCache[key] !== val) {
        datasetCache[key] = val;
        document.body.dataset[key] = val;
      }
    };
    const transitionEngine = new CameraTransitionEngine(currentIsoYaw);

    const aspect = width / Math.max(1, height);
    // Tighter near/far planes improve depth precision for isometric distance 32
    const camera = new THREE.OrthographicCamera(
      -currentOrthoSize * aspect,
      currentOrthoSize * aspect,
      currentOrthoSize,
      -currentOrthoSize,
      2,
      96
    );
    // First-person perspective camera used automatically when player steps indoors
    const fpwCamera = new THREE.PerspectiveCamera(72, aspect, 0.08, 96);
    fpwCamera.rotation.order = 'YXZ';

    const applyProjection = (size: number) => {
      const cw = container.clientWidth || window.innerWidth || 1280;
      const ch = container.clientHeight || window.innerHeight || 720;
      const asp = cw / Math.max(1, ch);
      camera.left = -size * asp;
      camera.right = size * asp;
      camera.top = size;
      camera.bottom = -size;
      camera.updateProjectionMatrix();
      fpwCamera.aspect = asp;
      fpwCamera.updateProjectionMatrix();
    };

    const raycastGround = (clientX: number, clientY: number, out: THREE.Vector3): boolean => {
      const rect = renderer.domElement.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return false;
      _ndcVec.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      _ndcVec.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      camera.updateMatrixWorld(true);
      _raycaster.setFromCamera(_ndcVec, camera);
      return _raycaster.ray.intersectPlane(_groundPlane, out) !== null;
    };

    _currentTarget.set(0.0, 1.35, -1.6);
    camera.position.set(
      _currentTarget.x + Math.sin(currentIsoYaw) * Math.cos(currentElevation) * ISO_DISTANCE,
      _currentTarget.y + Math.sin(currentElevation) * ISO_DISTANCE,
      _currentTarget.z + Math.cos(currentIsoYaw) * Math.cos(currentElevation) * ISO_DISTANCE
    );
    camera.lookAt(_currentTarget);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);

    // Warm-vs-cool Lumen-inspired lighting rig with clean gradient dusk shadows
    const hemi = new THREE.HemisphereLight(0xa4bedb, 0x262b33, 1.45);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xffe1b8, 2.1);
    keyLight.position.set(8, 15, 9);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 45;
    const sd = 14;
    keyLight.shadow.camera.left = -sd;
    keyLight.shadow.camera.right = sd;
    keyLight.shadow.camera.top = sd;
    keyLight.shadow.camera.bottom = -sd;
    keyLight.shadow.bias = -0.0007;
    keyLight.shadow.normalBias = 0.03;
    scene.add(keyLight);
    scene.add(keyLight.target);

    const rimLight = new THREE.DirectionalLight(0x6b96c4, 1.25);
    rimLight.position.set(-10, 9, -11);
    scene.add(rimLight);

    // Warm tungsten doorway bounce light spilling out from the panel house South entrance onto the walkway
    const doorwayLumenLight = new THREE.PointLight(0xffad4f, 13.5, 14.5, 1.55);
    doorwayLumenLight.position.set(COURSE.building.doorXCenter, 2.1, COURSE.building.zMax + 1.0);
    scene.add(doorwayLumenLight);

    const maxAniso = 1;
    const course = buildDemoCourse(maxAniso);
    scene.add(course.group);

    const livingWorld = createInitialLivingWorld();
    const livingVisuals = createLivingWorldVisuals(livingWorld);
    livingVisuals.sync(livingWorld);
    scene.add(livingVisuals.root);

    const factory = createFactoryBuilderVisuals();
    scene.add(factory.root);

    const rig = createHumanoidRig();
    scene.add(rig.root);

    // Apply crisp PS1 low-poly aesthetic: flatShading on solid meshes + NearestFilter textures (no blurry filtering)
    const visitedTex = new Set<THREE.Texture>();
    const visitedMat = new Set<THREE.Material>();
    scene.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (!m || visitedMat.has(m)) continue;
        visitedMat.add(m);
        if (m instanceof THREE.MeshStandardMaterial) {
          if (!m.transparent) {
            m.flatShading = true;
          }
          const maps = [m.map, m.roughnessMap, m.bumpMap, m.normalMap, m.emissiveMap];
          for (const tex of maps) {
            if (!tex || visitedTex.has(tex)) continue;
            visitedTex.add(tex);
            tex.minFilter = THREE.NearestFilter;
            tex.magFilter = THREE.NearestFilter;
            tex.generateMipmaps = false;
            tex.anisotropy = 1;
            tex.needsUpdate = true;
          }
          m.needsUpdate = true;
        }
      }
    });

    const particles = new ParticlePool();
    scene.add(particles.mesh);

    const shadowTex = createContactShadowTexture();
    const contactShadowGeo = new THREE.CircleGeometry(0.64, 10);
    const contactShadowMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.78,
    });
    const contactShadow = new THREE.Mesh(contactShadowGeo, contactShadowMat);
    contactShadow.rotation.x = -Math.PI / 2;
    scene.add(contactShadow);

    const gizmoGroup = new THREE.Group();
    const sphereGizmoGeo = new THREE.SphereGeometry(0.2, 8, 6);
    const sphereGizmoMat = new THREE.MeshBasicMaterial({
      color: 0x10b981,
      wireframe: true,
      transparent: true,
      opacity: 0.65,
    });
    const sphereGizmo = new THREE.Mesh(sphereGizmoGeo, sphereGizmoMat);
    gizmoGroup.add(sphereGizmo);

    const arrowHelper = new THREE.ArrowHelper(
      new THREE.Vector3(0, 0, -1),
      new THREE.Vector3(0, 0.08, 0),
      0.8,
      0xf59e0b,
      0.22,
      0.14
    );
    gizmoGroup.add(arrowHelper);
    scene.add(gizmoGroup);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Pointer interaction state: MMB/RMB pan + build picking + L-shape belt drag + multi-touch pinch/pan + FPW look
    let isPanning = false;
    let panLastX = 0;
    let panLastY = 0;
    let hoverWorldX = 0;
    let hoverWorldZ = 0;
    let hasHoverWorld = false;
    let beltDragStart: GridCell | null = null;
    let lastReportedCellKey = '';
    const activeTouches = new Map<number, { x: number; y: number }>();
    let lastPinchDist: number | null = null;
    let lastTouchMid: { x: number; y: number } | null = null;
    let touchTapStart: { x: number; y: number; moved: boolean } | null = null;
    // First-person indoor camera look state
    let wasIndoor = false;
    let fpwYaw = 0;
    let fpwPitch = -0.04;
    let isFpwDragging = false;
    let fpwDragLastX = 0;
    let fpwDragLastY = 0;
    const isIndoorViewActive = () =>
      simRef.current.isIndoor &&
      gameModeRef.current === 'playing' &&
      studioDrawerRef.current === 'none';
    const releasePointerLockIfOwned = () => {
      try {
        if (document.pointerLockElement === renderer.domElement) {
          document.exitPointerLock?.();
        }
      } catch {
        // ignore pointer lock restrictions in embedded frames
      }
    };
    const safeSetPointerCapture = (el: Element | null, pointerId: number) => {
      if (!el || typeof el.setPointerCapture !== 'function') return;
      try {
        if (document.pointerLockElement) return;
        el.setPointerCapture(pointerId);
      } catch {
        // ignore InvalidStateError / NotFoundError for inactive, synthetic, or pointer-locked pointers
      }
    };
    const safeReleasePointerCapture = (el: Element | null, pointerId: number) => {
      if (!el || typeof el.releasePointerCapture !== 'function') return;
      try {
        if (el.hasPointerCapture?.(pointerId)) {
          el.releasePointerCapture(pointerId);
        }
      } catch {
        // ignore if capture was never acquired or already released by browser
      }
    };

    const applyScreenPanDelta = (dxPx: number, dyPx: number) => {
      const rect = renderer.domElement.getBoundingClientRect();
      const worldPerPx = (currentOrthoSize * 2) / Math.max(1, rect.height);
      const screenRightWorldX = Math.cos(currentIsoYaw);
      const screenRightWorldZ = -Math.sin(currentIsoYaw);
      const sinE = Math.max(0.35, Math.sin(currentElevation));
      const screenUpWorldX = -Math.sin(currentIsoYaw) / sinE;
      const screenUpWorldZ = -Math.cos(currentIsoYaw) / sinE;

      const nextPanX =
        targetPanOffsetRef.current.x - dxPx * worldPerPx * screenRightWorldX + dyPx * worldPerPx * screenUpWorldX;
      const nextPanZ =
        targetPanOffsetRef.current.z - dxPx * worldPerPx * screenRightWorldZ + dyPx * worldPerPx * screenUpWorldZ;
      targetPanOffsetRef.current = clampPanOffset(nextPanX, nextPanZ);
    };

    const getBuildTargetCell = (clientX: number, clientY: number, shiftFree: boolean): GridCell | null => {
      if (!raycastGround(clientX, clientY, _hitVec)) return null;
      if (shiftFree) {
        return { x: Math.round(_hitVec.x * 10) / 10, z: Math.round(_hitVec.z * 10) / 10 };
      }
      return snapToGrid(_hitVec.x, _hitVec.z, 1);
    };

    const removeBuildingAt = (x: number, z: number) => {
      const current = placedBuildingsRef.current;
      const idx = current.findIndex((b) => Math.abs(b.x - x) < 0.65 && Math.abs(b.z - z) < 0.65);
      if (idx >= 0) {
        const next = [...current];
        next.splice(idx, 1);
        setPlacedBuildings(next);
        proceduralAudio.playEvent('ButtonPressed');
      }
    };

    const placeBuildingAt = (cell: GridCell) => {
      const blocked = isCellOccupied(cell.x, cell.z, placedBuildingsRef.current, STATIC_BUILD_OBSTACLES);
      if (!blocked) {
        const newB: PlacedBuilding = {
          id: `b_${nextBuildingIdRef.current++}`,
          kind: buildItemRef.current,
          x: cell.x,
          z: cell.z,
          rotationIndex: buildRotationRef.current,
        };
        setPlacedBuildings((prev) => [...prev, newB]);
        proceduralAudio.playEvent('ItemAttached');
      } else {
        proceduralAudio.playEvent('PunchHit_L');
      }
    };

    const onPointerDown = (e: PointerEvent) => {
      proceduralAudio.unlock();
      if (studioDrawerRef.current !== 'none') return;

      // Multi-touch gesture tracking (2-finger pinch zoom + pan; 1-finger tap/pan in Build mode)
      if (e.pointerType === 'touch') {
        activeTouches.set(e.pointerId, { x: e.clientX, y: e.clientY });
        safeSetPointerCapture(renderer.domElement, e.pointerId);
        if (activeTouches.size === 2) {
          const pts = Array.from(activeTouches.values());
          lastPinchDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
          lastTouchMid = { x: (pts[0].x + pts[1].x) * 0.5, y: (pts[0].y + pts[1].y) * 0.5 };
          touchTapStart = null;
        } else if (activeTouches.size === 1) {
          lastPinchDist = null;
          lastTouchMid = { x: e.clientX, y: e.clientY };
          touchTapStart = { x: e.clientX, y: e.clientY, moved: false };
        }
        return;
      }

      // In First-Person indoor view, left/right drag (plus optional pointer lock) looks around
      if (isIndoorViewActive() && !buildModeRef.current && (e.button === 0 || e.button === 2)) {
        e.preventDefault();
        isFpwDragging = true;
        fpwDragLastX = e.clientX;
        fpwDragLastY = e.clientY;
        if (e.button === 0 && document.pointerLockElement !== renderer.domElement) {
          let lockAttempted = false;
          try {
            const maybePromise = renderer.domElement.requestPointerLock?.() as unknown as Promise<void> | undefined;
            lockAttempted = Boolean(maybePromise);
            maybePromise?.catch?.(() => {
              // iframe or browser cooldown may reject pointer lock; drag fallback still works seamlessly
            });
          } catch {
            // iframe may reject pointer lock; drag fallback still works seamlessly
          }
          if (!lockAttempted) {
            safeSetPointerCapture(renderer.domElement, e.pointerId);
          }
        } else {
          safeSetPointerCapture(renderer.domElement, e.pointerId);
        }
        return;
      }

      // Middle mouse OR right mouse (outside build mode) starts smooth camera pan
      if (e.button === 1 || (e.button === 2 && !buildModeRef.current)) {
        e.preventDefault();
        isPanning = true;
        panLastX = e.clientX;
        panLastY = e.clientY;
        safeSetPointerCapture(renderer.domElement, e.pointerId);
        return;
      }

      if (!buildModeRef.current || gameModeRef.current !== 'playing') return;

      const cell = getBuildTargetCell(e.clientX, e.clientY, e.shiftKey);
      if (!cell) return;

      if (e.button === 2) {
        e.preventDefault();
        removeBuildingAt(cell.x, cell.z);
        return;
      }

      if (e.button === 0) {
        if (buildItemRef.current === 'belt') {
          beltDragStart = snapToGrid(cell.x, cell.z, 1);
        } else {
          placeBuildingAt(cell);
        }
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch' && activeTouches.has(e.pointerId)) {
        activeTouches.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (activeTouches.size === 2) {
          const pts = Array.from(activeTouches.values());
          const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
          const mid = { x: (pts[0].x + pts[1].x) * 0.5, y: (pts[0].y + pts[1].y) * 0.5 };
          if (lastPinchDist !== null && dist > 12) {
            const nextSize = clampOrthoSize(targetOrthoSizeRef.current * (lastPinchDist / dist));
            targetOrthoSizeRef.current = nextSize;
            setOrthoSizeDisplay(Math.round(nextSize * 10) / 10);
          }
          if (lastTouchMid !== null) {
            applyScreenPanDelta(mid.x - lastTouchMid.x, mid.y - lastTouchMid.y);
          }
          lastPinchDist = dist;
          lastTouchMid = mid;
          return;
        }
        if (activeTouches.size === 1 && lastTouchMid !== null) {
          const dx = e.clientX - lastTouchMid.x;
          const dy = e.clientY - lastTouchMid.y;
          if (touchTapStart && Math.hypot(e.clientX - touchTapStart.x, e.clientY - touchTapStart.y) > 10) {
            touchTapStart.moved = true;
          }
          if (isIndoorViewActive()) {
            fpwYaw -= dx * 0.0055;
            fpwPitch = Math.max(-1.25, Math.min(1.25, fpwPitch - dy * 0.0045));
          } else if (touchTapStart?.moved || !buildModeRef.current) {
            applyScreenPanDelta(dx, dy);
          }
          lastTouchMid = { x: e.clientX, y: e.clientY };
        }
        return;
      }

      // First-person look via pointer lock OR click-drag fallback
      if (isIndoorViewActive()) {
        if (document.pointerLockElement === renderer.domElement) {
          fpwYaw -= e.movementX * 0.0028;
          fpwPitch = Math.max(-1.25, Math.min(1.25, fpwPitch - e.movementY * 0.0024));
          return;
        }
        if (isFpwDragging) {
          const dxPx = e.clientX - fpwDragLastX;
          const dyPx = e.clientY - fpwDragLastY;
          fpwDragLastX = e.clientX;
          fpwDragLastY = e.clientY;
          fpwYaw -= dxPx * 0.0048;
          fpwPitch = Math.max(-1.25, Math.min(1.25, fpwPitch - dyPx * 0.0042));
          return;
        }
      }

      if (isPanning) {
        const dxPx = e.clientX - panLastX;
        const dyPx = e.clientY - panLastY;
        panLastX = e.clientX;
        panLastY = e.clientY;
        applyScreenPanDelta(dxPx, dyPx);
        return;
      }

      if (buildModeRef.current && raycastGround(e.clientX, e.clientY, _hitVec)) {
        hasHoverWorld = true;
        hoverWorldX = _hitVec.x;
        hoverWorldZ = _hitVec.z;
        const cell = e.shiftKey
          ? { x: Math.round(_hitVec.x * 10) / 10, z: Math.round(_hitVec.z * 10) / 10 }
          : snapToGrid(_hitVec.x, _hitVec.z, 1);
        const key = `${cell.x},${cell.z}`;
        if (key !== lastReportedCellKey) {
          lastReportedCellKey = key;
          setHoverCell(cell);
        }
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      if (e.pointerType === 'touch') {
        if (
          activeTouches.size === 1 &&
          touchTapStart &&
          !touchTapStart.moved &&
          buildModeRef.current &&
          gameModeRef.current === 'playing'
        ) {
          const cell = getBuildTargetCell(e.clientX, e.clientY, false);
          if (cell) {
            placeBuildingAt(cell);
          }
        }
        activeTouches.delete(e.pointerId);
        if (activeTouches.size < 2) lastPinchDist = null;
        if (activeTouches.size === 0) {
          lastTouchMid = null;
          touchTapStart = null;
        }
        safeReleasePointerCapture(renderer.domElement, e.pointerId);
        return;
      }

      if (isFpwDragging && (e.button === 0 || e.button === 2)) {
        isFpwDragging = false;
        safeReleasePointerCapture(renderer.domElement, e.pointerId);
        return;
      }

      if (isPanning && (e.button === 1 || e.button === 2)) {
        isPanning = false;
        safeReleasePointerCapture(renderer.domElement, e.pointerId);
        return;
      }
      if (beltDragStart && e.button === 0 && buildModeRef.current) {
        const endCell = getBuildTargetCell(e.clientX, e.clientY, false) ?? beltDragStart;
        const path = computeManhattanBeltPath(beltDragStart, endCell, buildRotationRef.current);
        const additions: PlacedBuilding[] = [];
        const existing = placedBuildingsRef.current;
        for (const p of path) {
          if (!isCellOccupied(p.x, p.z, [...existing, ...additions], STATIC_BUILD_OBSTACLES)) {
            additions.push({
              id: `b_${nextBuildingIdRef.current++}`,
              kind: 'belt',
              x: p.x,
              z: p.z,
              rotationIndex: p.rotationIndex,
            });
          }
        }
        if (additions.length > 0) {
          setPlacedBuildings((prev) => [...prev, ...additions]);
          proceduralAudio.playEvent('LeverToggled');
        }
        beltDragStart = null;
      }
    };

    const onPointerCancel = (e: PointerEvent) => {
      if (e.pointerType === 'touch') {
        activeTouches.delete(e.pointerId);
        lastPinchDist = null;
        lastTouchMid = null;
        touchTapStart = null;
      }
      isPanning = false;
      isFpwDragging = false;
      safeReleasePointerCapture(renderer.domElement, e.pointerId);
    };

    const onDoubleClick = (e: MouseEvent) => {
      if (buildModeRef.current || isIndoorViewActive() || studioDrawerRef.current !== 'none') return;
      if (raycastGround(e.clientX, e.clientY, _hitVec)) {
        const s = simRef.current;
        const targetX = _hitVec.x - s.x * 0.72;
        const targetZ = _hitVec.z - (s.z * 0.72 - 1.1);
        targetPanOffsetRef.current = clampPanOffset(targetX, targetZ);
        showToast('Kamera zaměřena na bod');
      }
    };

    const onContextMenu = (e: MouseEvent) => {
      if (buildModeRef.current || isPanning || isFpwDragging || isIndoorViewActive()) {
        e.preventDefault();
      }
    };

    // Zoom-to-Cursor (orthographicSize 4..25)
    const onWheel = (e: WheelEvent) => {
      if (studioDrawerRef.current !== 'none' || isIndoorViewActive()) return;
      e.preventDefault();

      const hasBefore = raycastGround(e.clientX, e.clientY, _hitVec);
      const beforeX = _hitVec.x;
      const beforeZ = _hitVec.z;

      const factor = e.deltaY > 0 ? 1.12 : 0.89;
      const nextSize = clampOrthoSize(targetOrthoSizeRef.current * factor);
      targetOrthoSizeRef.current = nextSize;
      // Instant projection probe for exact cursor world compensation
      const prevSize = currentOrthoSize;
      applyProjection(nextSize);
      if (hasBefore && raycastGround(e.clientX, e.clientY, _hitVec)) {
        const delta = computeZoomToCursorDelta(beforeX, beforeZ, _hitVec.x, _hitVec.z);
        targetPanOffsetRef.current = clampPanOffset(
          targetPanOffsetRef.current.x + delta.dx,
          targetPanOffsetRef.current.z + delta.dz
        );
      }
      applyProjection(prevSize);

      setOrthoSizeDisplay(Math.round(nextSize * 10) / 10);
    };

    // Keyboard input tracking on window
    const pressedKeys = pressedKeysRef.current;
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        return;
      }
      proceduralAudio.unlock();
      if (gameModeRef.current !== 'playing' || studioDrawerRef.current !== 'none') return;

      const code = e.code;
      if (
        code === 'Space' ||
        code === 'ArrowUp' ||
        code === 'ArrowDown' ||
        code === 'ArrowLeft' ||
        code === 'ArrowRight'
      ) {
        e.preventDefault();
      }
      if (!pressedKeys.has(code)) {
        if (code === 'Space') pendingActionRef.current.jump = true;
        if (code === 'KeyE') pendingActionRef.current.interact = true;
        if (code === 'KeyF') pendingActionRef.current.attack = true;
        if (code === 'KeyC') pendingActionRef.current.crouch = true;
      }
      pressedKeys.add(code);
    };
    const onKeyUp = (e: KeyboardEvent) => {
      pressedKeys.delete(e.code);
    };
    const onBlur = () => {
      pressedKeys.clear();
      isPanning = false;
      isFpwDragging = false;
      beltDragStart = null;
      releasePointerLockIfOwned();
    };
    const onVisibility = () => {
      if (document.hidden) {
        pressedKeys.clear();
        isPanning = false;
        isFpwDragging = false;
        beltDragStart = null;
        releasePointerLockIfOwned();
      }
    };
    const onPointerUnlock = () => proceduralAudio.unlock();

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    window.addEventListener('pointerdown', onPointerUnlock, { passive: true });
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerCancel);
    renderer.domElement.addEventListener('dblclick', onDoubleClick);
    renderer.domElement.addEventListener('contextmenu', onContextMenu);
    renderer.domElement.addEventListener('wheel', onWheel, { passive: false });
    document.addEventListener('visibilitychange', onVisibility);

    const ro = new ResizeObserver(() => {
      const w = container.clientWidth || window.innerWidth || 1280;
      const h = container.clientHeight || window.innerHeight || 720;
      applyProjection(currentOrthoSize);
      renderer.setSize(w, h);
      ps1Pass.resize(w, h);
    });
    ro.observe(container);

    let frameId = 0;
    let disposed = false;
    let lastTime = performance.now();
    let hudAccum = 0;
    let tourTime = 0;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const st = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (st === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function processEvents(s: LocomotionState) {
      if (s.events.length === 0) return;
      const newest = s.events[0];
      if (newest.id <= lastEventIdRef.current) return;
      lastEventIdRef.current = newest.id;
      const tag = newest.tag;
      proceduralAudio.playEvent(tag);

      if (tag === 'PunchHit_L' || tag === 'PunchHit_R') {
        const hitX = s.x - Math.sin(s.yaw) * 0.85;
        const hitZ = s.z - Math.cos(s.yaw) * 0.85;
        particles.spawnBurst(hitX, s.y + 1.15, hitZ, 12, 0xf59e0b, 2.8, 0.35, 1.0, 4.5);
        if (inputDeviceRef.current === 'gamepad') triggerGamepadRumble(0.55, 110);
      } else if (tag === 'LandImpact') {
        particles.spawnBurst(s.x, s.y + 0.05, s.z, 10, 0xdbe4ee, 2.1, 0.42, 1.25, 3.8);
        if (inputDeviceRef.current === 'gamepad') triggerGamepadRumble(0.28, 70);
      } else if (tag === 'JumpTakeoff') {
        particles.spawnBurst(s.x, s.y + 0.05, s.z, 6, 0xdbe4ee, 1.4, 0.34, 0.9, 3.2);
      } else if (tag === 'SlideStart') {
        particles.spawnBurst(s.x, s.y + 0.06, s.z, 10, 0xcbd5e1, 1.8, 0.5, 1.15, 2.4);
      } else if (tag.startsWith('Footstep') || tag.startsWith('StairStep')) {
        particles.spawnBurst(s.x, s.y + 0.04, s.z, 3, 0xdce4ed, 0.85, 0.28, 0.65, 2.2);
      } else if (tag === 'BodyImpactGround') {
        particles.spawnBurst(s.x, s.y + 0.08, s.z, 14, 0xdbe4ee, 2.4, 0.5, 1.35, 4.2);
        if (inputDeviceRef.current === 'gamepad') triggerGamepadRumble(0.7, 160);
      } else if (tag === 'ButtonPressed' || tag === 'LeverToggled' || tag === 'ItemAttached' || tag.startsWith('DoorSwing')) {
        particles.spawnBurst(s.x - Math.sin(s.yaw) * 0.65, s.y + 0.95, s.z - Math.cos(s.yaw) * 0.65, 8, 0xf59e0b, 1.6, 0.38, 0.8, 2.5);
      }
    }

    function syncVisuals(dt: number, camDt: number) {
      const s = simRef.current;
      const cfg = configRef.current;
      const camCfg = cameraSettingsRef.current;
      const mode = gameModeRef.current;

      const indoorActive = s.isIndoor && mode !== 'title' && studioDrawerRef.current === 'none';
      if (indoorActive !== wasIndoor) {
        wasIndoor = indoorActive;
        document.body.dataset.viewMode = indoorActive ? 'fpw' : 'iso';
        if (indoorActive) {
          fpwYaw = s.yaw;
          fpwPitch = -0.04;
          isPanning = false;
          showToastRef.current('Interiér · Pohled z první osoby (FPW)');
        } else {
          isFpwDragging = false;
          releasePointerLockIfOwned();
          showToastRef.current('Exteriér · Izometrická kamera');
        }
      } else if (!document.body.dataset.viewMode) {
        document.body.dataset.viewMode = indoorActive ? 'fpw' : 'iso';
      }

      rig.root.position.set(s.x, s.y, s.z);
      rig.root.rotation.y = s.yaw;
      rig.root.visible = !indoorActive;
      updateHumanoidPose(rig, s, dt);

      contactShadow.visible = !indoorActive;
      contactShadow.position.set(s.x, s.groundHeight + 0.018, s.z);
      const airScale = Math.max(0.4, 1 - (s.y - s.groundHeight) * 0.28);
      contactShadow.scale.set(airScale, airScale, 1);
      contactShadowMat.opacity = 0.72 * airScale;

      course.doorPivot.rotation.y = -s.doorOpenAmount * (Math.PI * 0.52);

      // Step & sync living sídliště world (10 NPCs, 2 leashed dogs, 4 cars, 3 cats, 12 pigeons)
      stepLivingWorld(livingWorld, s.x, s.z, dt);
      livingVisuals.sync(livingWorld);

      // Animate automatic sliding double doors independently for Panelák A + all 3 shops
      for (let i = 0; i < course.buildingDoors.length; i++) {
        const door = course.buildingDoors[i];
        const b = door.def;
        const doorZ = b.doorSide === 'south' ? b.zMax : b.zMin;
        let shouldOpen = Math.hypot(s.x - b.doorXCenter, s.z - doorZ) < 3.1;
        if (!shouldOpen) {
          for (let n = 0; n < livingWorld.npcs.length; n++) {
            const npc = livingWorld.npcs[n];
            if (Math.hypot(npc.x - b.doorXCenter, npc.z - doorZ) < 2.2) {
              shouldOpen = true;
              break;
            }
          }
        }
        const targetOpen = shouldOpen ? 1 : 0;
        door.openAmount += (targetOpen - door.openAmount) * (1 - Math.exp(-6.2 * dt));
        const slide = door.openAmount * 0.9;
        door.leafL.position.x = b.doorXCenter - door.leafW * 0.5 - slide;
        door.leafR.position.x = b.doorXCenter + door.leafW * 0.5 + slide;
        const openNow = door.openAmount > 0.45;
        door.statusMat.color.setHex(openNow ? 0x10b981 : 0xf59e0b);
        door.statusMat.emissive.setHex(openNow ? 0x059669 : 0xd97706);
      }

      course.leverPivot.rotation.x = -0.55 + s.leverAngle * 1.1;
      course.dummyPivot.rotation.x = -s.dummyHitTilt;
      course.buttonCap.position.y = 0.96 - s.buttonPressedAmount * 0.03;
      course.buttonMat.color.setHex(s.buttonPressedAmount > 0.5 ? 0x10b981 : 0xf59e0b);
      course.buttonMat.emissive.setHex(s.buttonPressedAmount > 0.5 ? 0x059669 : 0xb45309);
      course.leverTipMat.color.setHex(s.leverAngle > 0.5 ? 0x10b981 : 0xf59e0b);
      course.leverTipMat.emissive.setHex(s.leverAngle > 0.5 ? 0x059669 : 0xb45309);

      if (s.cubePickedUp) {
        rig.root.updateMatrixWorld(true);
        rig.carrySocket.getWorldPosition(_carryWorldPos);
        course.pickupCrate.position.lerp(_carryWorldPos, 1 - Math.exp(-16 * dt));
        course.pickupCrate.rotation.y = s.yaw;
      } else {
        course.pickupCrate.position.lerp(course.pickupHomePos, 1 - Math.exp(-10 * dt));
        course.pickupCrate.rotation.y = 0;
      }

      const showG = camCfg.showGizmos && mode !== 'title' && !indoorActive;
      gizmoGroup.visible = showG;
      if (showG) {
        sphereGizmo.position.set(s.x, s.y + 0.1 - cfg.rayLength, s.z);
        const rScale = cfg.sphereRadius / 0.2;
        sphereGizmo.scale.set(rScale, rScale, rScale);
        sphereGizmoMat.color.setHex(s.isGrounded ? 0x10b981 : 0xf59e0b);

        const speedMag = Math.hypot(s.vx, s.vz);
        arrowHelper.position.set(s.x, s.y + 0.08, s.z);
        if (speedMag > 0.15) {
          _arrowDir.set(s.vx / speedMag, 0, s.vz / speedMag);
          arrowHelper.setDirection(_arrowDir);
          arrowHelper.setLength(Math.min(2.0, 0.45 + speedMag * 0.28), 0.22, 0.14);
          arrowHelper.visible = true;
        } else {
          arrowHelper.visible = false;
        }
      }

      // Sync placed factory buildings & animated belt arrows
      factory.syncPlaced(placedBuildingsRef.current);
      factory.animate(s.elapsed);

      // Update build ghost preview & L-shape Manhattan belt drag preview
      const showBuild = buildModeRef.current && mode === 'playing' && studioDrawerRef.current === 'none';
      if (showBuild && hasHoverWorld) {
        const shiftFree = pressedKeys.has('ShiftLeft') || pressedKeys.has('ShiftRight');
        const gx = shiftFree ? Math.round(hoverWorldX * 10) / 10 : Math.round(hoverWorldX);
        const gz = shiftFree ? Math.round(hoverWorldZ * 10) / 10 : Math.round(hoverWorldZ);

        if (beltDragStart && buildItemRef.current === 'belt') {
          const endCell = snapToGrid(hoverWorldX, hoverWorldZ, 1);
          const path = computeManhattanBeltPath(beltDragStart, endCell, buildRotationRef.current);
          const flags = path.map((p) => !isCellOccupied(p.x, p.z, placedBuildingsRef.current, STATIC_BUILD_OBSTACLES));
          factory.syncGhost('belt', gx, gz, buildRotationRef.current, true, false);
          factory.overlayGroup.visible = true;
          factory.overlayGroup.position.set(endCell.x, 0, endCell.z);
          factory.syncBeltPreview(path, flags, true);
        } else {
          const valid = !isCellOccupied(gx, gz, placedBuildingsRef.current, STATIC_BUILD_OBSTACLES);
          factory.syncGhost(buildItemRef.current, gx, gz, buildRotationRef.current, valid, true);
          factory.syncBeltPreview([], [], false);
        }
      } else {
        factory.syncGhost(buildItemRef.current, 0, 0, buildRotationRef.current, true, false);
        factory.syncBeltPreview([], [], false);
      }

      // Smooth 2.5D isometric camera damping + quaternion Slerp 90° snap transition (uses camDt so slow-mo never drags camera)
      const desiredAngleIdx = isoAngleIndexRef.current;
      const targetYaw = getIsometricYawRadians(desiredAngleIdx);
      const targetElev = ISO_PROJECTIONS[camCfg.isoProjection].elevationRad;
      currentElevation += (targetElev - currentElevation) * (1 - Math.exp(-8 * camDt));

      if (desiredAngleIdx !== lastSnappedIndex) {
        lastSnappedIndex = desiredAngleIdx;
        transitionEngine.snapToYaw(targetYaw);
      }

      const transResult = transitionEngine.update(camDt, camCfg.transition);

      const panDamp = 1 - Math.exp(-9 * camDt);
      panOffsetRef.current.x += (targetPanOffsetRef.current.x - panOffsetRef.current.x) * panDamp;
      panOffsetRef.current.z += (targetPanOffsetRef.current.z - panOffsetRef.current.z) * panDamp;

      if (mode === 'title') {
        tourTime += camDt * 0.25;
        currentIsoYaw = transitionEngine.transitioning
          ? transResult.yawRad
          : dampAngleRad(currentIsoYaw, transResult.yawRad + Math.sin(tourTime) * 0.14, 3.2, camDt);
        const shiftLeft = studioDrawerRef.current === 'none' ? 2.15 : 0;
        const rightX = Math.cos(currentIsoYaw);
        const rightZ = -Math.sin(currentIsoYaw);
        _desiredTarget.set(-rightX * shiftLeft, 0.9, -1.6 - rightZ * shiftLeft);
      } else {
        currentIsoYaw = transResult.yawRad;
        _desiredTarget.set(
          s.x * 0.72 + panOffsetRef.current.x,
          s.y + 0.85,
          s.z * 0.72 - 1.1 + panOffsetRef.current.z
        );
      }

      // Keep crisp locked low-res PS1 pixel density (adaptive upward DPR scaling disabled)
      if (dprAdjustCooldown > 0) {
        dprAdjustCooldown -= camDt;
      }

      // Budget-aware angular-velocity motion blur (zero per-frame React re-renders or redundant DOM writes)
      const blurStrength = transResult.blurActive ? transResult.blurIntensity : 0;
      const tierScale = transResult.tier === 'Full' ? 1.0 : transResult.tier === 'HalfRes' ? 0.5 : 0.0;
      const blurPx = isSoftwareGl ? 0 : Math.round(blurStrength * 9.0 * tierScale * 10) / 10;
      if (blurPx !== lastAppliedBlurPx) {
        lastAppliedBlurPx = blurPx;
        renderer.domElement.style.filter = blurPx > 0.05 ? `blur(${blurPx}px)` : '';
      }
      if (blurOverlayRef.current) {
        const edgeOpacity = transResult.blurActive ? Math.min(0.65, blurStrength * 1.45 * tierScale).toFixed(2) : '0';
        if (edgeOpacity !== lastEdgeOpacity) {
          lastEdgeOpacity = edgeOpacity;
          blurOverlayRef.current.style.opacity = edgeOpacity;
        }
      }
      if (transResult.tier !== lastBlurTierRef.current) {
        lastBlurTierRef.current = transResult.tier;
        onBlurTierChangeRef.current?.(transResult.tier);
      }
      setDatasetIfChanged('blurTier', transResult.tier);
      setDatasetIfChanged('blurIntensity', blurStrength.toFixed(2));
      setDatasetIfChanged('avgFrameMs', transitionEngine.avgFrameMs.toFixed(0));
      setDatasetIfChanged('isoTransitioning', transitionEngine.transitioning ? 'true' : 'false');
      setDatasetIfChanged('snapCount', String(transitionEngine.snapCount));

      const targetDamp = 1 - Math.exp(-6.5 * camDt);
      _currentTarget.lerp(_desiredTarget, targetDamp);

      const nextOrtho = currentOrthoSize + (targetOrthoSizeRef.current - currentOrthoSize) * (1 - Math.exp(-10 * camDt));
      if (Math.abs(nextOrtho - currentOrthoSize) > 0.002) {
        currentOrthoSize = nextOrtho;
        applyProjection(currentOrthoSize);
      }
      setDatasetIfChanged('orthoSize', currentOrthoSize.toFixed(1));

      const cosE = Math.cos(currentElevation);
      const sinE = Math.sin(currentElevation);
      camera.position.set(
        _currentTarget.x + Math.sin(currentIsoYaw) * cosE * ISO_DISTANCE,
        _currentTarget.y + sinE * ISO_DISTANCE,
        _currentTarget.z + Math.cos(currentIsoYaw) * cosE * ISO_DISTANCE
      );
      camera.lookAt(_currentTarget);

      if (s.cameraTrauma > 0.005 && mode === 'playing') {
        const shake = s.cameraTrauma * s.cameraTrauma;
        camera.rotation.z += Math.sin(s.elapsed * 43) * shake * 0.022;
        camera.position.y += Math.cos(s.elapsed * 37) * shake * 0.06;
      }

      // Snap directional shadow camera target to 0.25m increments for crisp non-swimming shadows
      if (keyLight.castShadow) {
        const snapX = Math.round(_currentTarget.x * 4) * 0.25;
        const snapZ = Math.round(_currentTarget.z * 4) * 0.25;
        keyLight.target.position.set(snapX, 0, snapZ);
        keyLight.position.set(snapX + 8, 15, snapZ + 9);
      }

      camera.updateMatrixWorld(true);
      camera.matrixWorldInverse.copy(camera.matrixWorld).invert();

      // Position First-Person PerspectiveCamera while indoors
      if (indoorActive) {
        const speedMag = Math.hypot(s.vx, s.vz);
        const bobAmp = s.isGrounded ? Math.min(1, speedMag / Math.max(0.5, cfg.runSpeed)) : 0;
        const headBob = bobAmp * Math.sin(s.cyclePhase * Math.PI * 4) * 0.032;
        const eyeH = s.isCrouching ? 1.12 : 1.62;
        const traumaShake = s.cameraTrauma > 0.005 && mode === 'playing' ? s.cameraTrauma * s.cameraTrauma : 0;
        fpwCamera.position.set(
          s.x,
          s.y + eyeH + headBob + Math.cos(s.elapsed * 37) * traumaShake * 0.035,
          s.z
        );
        fpwCamera.rotation.set(
          fpwPitch,
          fpwYaw,
          Math.sin(s.elapsed * 43) * traumaShake * 0.018,
          'YXZ'
        );
        fpwCamera.updateMatrixWorld(true);
        if (lastAppliedBlurPx !== 0) {
          lastAppliedBlurPx = 0;
          renderer.domElement.style.filter = '';
        }
      }

      // Occlusion fade: force walls & ceiling 100% opaque while indoors in FPW
      for (let i = 0; i < course.occluders.length; i++) {
        const occ = course.occluders[i];
        const blocking =
          !indoorActive &&
          mode !== 'title' &&
          isOccluderBlockingHero(
            camera.position.x,
            camera.position.y,
            camera.position.z,
            s.x,
            s.y + 1.0,
            s.z,
            occ.center.x,
            occ.center.y,
            occ.center.z,
            occ.radius
          );
        const goal = blocking ? 0.3 : 1.0;
        if (indoorActive || Math.abs(goal - occ.opacity) < 0.004) {
          if (occ.opacity === goal) continue;
          occ.opacity = goal;
        } else {
          occ.opacity += (goal - occ.opacity) * (1 - Math.exp(-10 * camDt));
        }
        const isFaded = occ.opacity < 0.985;
        for (let m = 0; m < occ.materials.length; m++) {
          const mat = occ.materials[m];
          if (mat.transparent !== isFaded) {
            mat.transparent = isFaded;
            mat.depthWrite = !isFaded;
            mat.needsUpdate = true;
          }
          mat.opacity = isFaded ? occ.opacity : 1.0;
        }
      }

      // Project world-space (E) interaction buttons with dirty-rect caching (hidden while indoors in FPW)
      const hidePrompts = mode !== 'playing' || studioDrawerRef.current !== 'none' || buildModeRef.current || indoorActive;
      if (hidePrompts) {
        if (!lastPromptsHidden) {
          lastPromptsHidden = true;
          for (let i = 0; i < s.interactables.length; i++) {
            const item = s.interactables[i];
            const el = promptBtnRefs.current[item.id];
            if (!el) continue;
            el.style.opacity = '0';
            el.style.pointerEvents = 'none';
            const prev = promptCache.get(item.id);
            if (prev) prev.visible = false;
          }
        }
        return;
      }
      lastPromptsHidden = false;

      const cw = renderer.domElement.clientWidth || container?.clientWidth || 1280;
      const ch = renderer.domElement.clientHeight || container?.clientHeight || 720;
      for (let i = 0; i < s.interactables.length; i++) {
        const item = s.interactables[i];
        const el = promptBtnRefs.current[item.id];
        if (!el) continue;
        _projVec.set(item.x, item.y + item.anchorY, item.z);
        const distToCam = camera.position.distanceTo(_projVec);
        _projVec.project(camera);
        const onScreen =
          distToCam >= 2.2 &&
          _projVec.z >= -1 &&
          _projVec.z <= 1 &&
          Math.abs(_projVec.x) <= 0.92 &&
          Math.abs(_projVec.y) <= 0.88;

        let cached = promptCache.get(item.id);
        if (!cached) {
          cached = { sx: -9999, sy: -9999, near: false, visible: false };
          promptCache.set(item.id, cached);
        }

        if (!onScreen) {
          if (cached.visible) {
            cached.visible = false;
            el.style.opacity = '0';
            el.style.pointerEvents = 'none';
          }
          continue;
        }
        const sx = (_projVec.x * 0.5 + 0.5) * cw;
        const sy = (-_projVec.y * 0.5 + 0.5) * ch;
        const isNear = s.nearestInteractableId === item.id;
        if (
          !cached.visible ||
          Math.abs(sx - cached.sx) > 0.4 ||
          Math.abs(sy - cached.sy) > 0.4
        ) {
          cached.sx = sx;
          cached.sy = sy;
          el.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -100%)`;
        }
        if (!cached.visible || cached.near !== isNear) {
          cached.visible = true;
          cached.near = isNear;
          el.style.opacity = isNear ? '1' : '0.88';
          el.style.pointerEvents = 'auto';
          el.style.zIndex = isNear ? '16' : '11';
          el.dataset.near = isNear ? 'true' : 'false';
        }
      }
    }

    function tick() {
      if (disposed) return;
      const now = performance.now();
      const rawDt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      const mode = gameModeRef.current;
      const dt = mode === 'paused' ? 0 : rawDt * cameraSettingsRef.current.timeScale;
      lastTime = now;

      if (mode === 'title') {
        simRef.current.elapsed += rawDt;
        particles.update(rawDt);
        syncVisuals(rawDt, rawDt);
      } else if (mode === 'paused') {
        // Keep rendering the frozen scene, but do not advance pose/world animation.
        // Camera damping still receives rawDt so UI camera transitions remain responsive.
        syncVisuals(0, rawDt);
      } else {
        const allowInput = mode === 'playing' && studioDrawerRef.current === 'none';
        const gp = gamepadPollerRef.current.pollBrowser();
        if (gp.active) {
          onGamepadActivityRef.current(gp.profile, gp.id);
        }

        if (allowInput && gp.connected) {
          if (gp.edges.pausePressed) {
            onTogglePauseRef.current();
          }
          if (gp.edges.mutePressed) {
            onToggleMuteRef.current();
          }
          if (gp.edges.camLeftPressed && !simRef.current.isIndoor) {
            setIsoAngleIndex((prev) => wrapIsoAngleIndex(prev - 1));
          }
          if (gp.edges.camRightPressed && !simRef.current.isIndoor) {
            setIsoAngleIndex((prev) => wrapIsoAngleIndex(prev + 1));
          }
          if (gp.edges.resetCamPressed) {
            if (simRef.current.isIndoor) {
              fpwPitch = -0.04;
            } else {
              handleFocusHome();
            }
          }
          if (simRef.current.isIndoor) {
            // Gamepad Right Stick looks around smoothly in First-Person View
            if (Math.abs(gp.panX) > 0.01) fpwYaw -= gp.panX * 2.4 * rawDt;
            if (Math.abs(gp.panY) > 0.01) fpwPitch = Math.max(-1.25, Math.min(1.25, fpwPitch + gp.panY * 1.75 * rawDt));
          } else if (Math.abs(gp.zoomDelta) > 0.01) {
            const nextSize = clampOrthoSize(targetOrthoSizeRef.current * (1 + gp.zoomDelta * 1.45 * rawDt));
            if (Math.abs(nextSize - targetOrthoSizeRef.current) > 0.005) {
              targetOrthoSizeRef.current = nextSize;
              if (hudAccum >= 0.08) {
                setOrthoSizeDisplay(Math.round(nextSize * 10) / 10);
              }
            }
          }
        }

        // Smooth keyboard yaw look with Z / X when indoors in FPW
        if (allowInput && simRef.current.isIndoor) {
          const turnDir = (pressedKeys.has('KeyZ') ? 1 : 0) - (pressedKeys.has('KeyX') ? 1 : 0);
          if (turnDir !== 0) {
            fpwYaw += turnDir * 2.1 * rawDt;
          }
        }

        const kbdX = allowInput
          ? (pressedKeys.has('KeyD') || pressedKeys.has('ArrowRight') ? 1 : 0) -
            (pressedKeys.has('KeyA') || pressedKeys.has('ArrowLeft') ? 1 : 0)
          : 0;
        const kbdY = allowInput
          ? (pressedKeys.has('KeyW') || pressedKeys.has('ArrowUp') ? 1 : 0) -
            (pressedKeys.has('KeyS') || pressedKeys.has('ArrowDown') ? 1 : 0)
          : 0;

        const touchIn = touchInputRef.current;
        const kbdMag = Math.hypot(kbdX, kbdY);
        const touchMag = allowInput ? Math.hypot(touchIn.moveX, touchIn.moveY) : 0;
        const gpMag = allowInput ? gp.moveMagnitude : 0;

        let screenX = kbdX;
        let screenY = kbdY;
        if (gpMag >= touchMag && gpMag > kbdMag) {
          screenX = gp.moveX;
          screenY = gp.moveY;
        } else if (touchMag > kbdMag) {
          screenX = touchIn.moveX;
          screenY = touchIn.moveY;
        }

        // In Build Mode, WASD / Left Stick / Touch Joystick pans the factory camera cleanly
        if (buildModeRef.current && (screenX !== 0 || screenY !== 0)) {
          const panSpeed = Math.max(4, currentOrthoSize * 1.15);
          const mapped = screenInputToWorld(screenX, screenY, currentIsoYaw);
          targetPanOffsetRef.current = clampPanOffset(
            targetPanOffsetRef.current.x + mapped.moveX * panSpeed * rawDt,
            targetPanOffsetRef.current.z - mapped.moveZ * panSpeed * rawDt
          );
          stepLocomotion(
            simRef.current,
            {
              moveX: 0,
              moveZ: 0,
              sprint: false,
              crouchToggle: false,
              jumpPressed: false,
              interactPressed: false,
              attackPressed: false,
              blockHeld: false,
            },
            configRef.current,
            dt
          );
        } else {
          const moveYaw = simRef.current.isIndoor ? fpwYaw : currentIsoYaw;
          const mapped =
            screenX !== 0 || screenY !== 0
              ? screenInputToWorld(screenX, screenY, moveYaw)
              : { moveX: 0, moveZ: 0 };

          const input: InputSnapshot = {
            moveX: mapped.moveX,
            moveZ: mapped.moveZ,
            sprint:
              allowInput &&
              (pressedKeys.has('ShiftLeft') ||
                pressedKeys.has('ShiftRight') ||
                touchIn.sprint ||
                gp.sprint),
            crouchToggle: allowInput && (pendingActionRef.current.crouch || touchIn.crouchToggle || gp.edges.crouchToggle),
            jumpPressed: allowInput && (pendingActionRef.current.jump || touchIn.jumpPressed || gp.edges.jumpPressed),
            interactPressed:
              allowInput && (pendingActionRef.current.interact || touchIn.interactPressed || gp.edges.interactPressed),
            attackPressed:
              allowInput && (pendingActionRef.current.attack || touchIn.attackPressed || gp.edges.attackPressed),
            blockHeld: allowInput && (pressedKeys.has('KeyQ') || touchIn.blockHeld || gp.blockHeld),
          };
          pendingActionRef.current.crouch = false;
          pendingActionRef.current.jump = false;
          pendingActionRef.current.interact = false;
          pendingActionRef.current.attack = false;
          touchIn.crouchToggle = false;
          touchIn.jumpPressed = false;
          touchIn.interactPressed = false;
          touchIn.attackPressed = false;

          stepLocomotion(simRef.current, input, configRef.current, dt);
          if (simRef.current.isIndoor) {
            simRef.current.yaw = fpwYaw;
          }
        }

        processEvents(simRef.current);
        particles.update(rawDt);
        syncVisuals(dt || 0.016, rawDt);

        if (
          mode === 'playing' &&
          !victoryFiredRef.current &&
          simRef.current.completedStationIds.length >= simRef.current.interactables.length
        ) {
          victoryFiredRef.current = true;
          proceduralAudio.playVictory();
          onAllCompletedRef.current();
        }

        hudAccum += rawDt;
        if (hudAccum >= 0.1) {
          hudAccum = 0;
          onHudUpdateRef.current(buildHudSnapshot(simRef.current));
        }
      }

      const renderCamera =
        simRef.current.isIndoor && gameModeRef.current !== 'title' && studioDrawerRef.current === 'none'
          ? fpwCamera
          : camera;
      ps1Pass.render(renderer, scene, renderCamera, now * 0.001);

      if (isSoftwareGl) afterDraw(tick);
      else frameId = requestAnimationFrame(tick);
    }

    syncVisuals(0.016, 0.016);
    onHudUpdateRef.current(buildHudSnapshot(simRef.current));
    ps1Pass.render(renderer, scene, camera, 0);
    if (isSoftwareGl) afterDraw(tick);
    else frameId = requestAnimationFrame(tick);

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      ro.disconnect();
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('pointerdown', onPointerUnlock);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerCancel);
      renderer.domElement.removeEventListener('dblclick', onDoubleClick);
      renderer.domElement.removeEventListener('contextmenu', onContextMenu);
      renderer.domElement.removeEventListener('wheel', onWheel);
      document.removeEventListener('visibilitychange', onVisibility);
      renderer.domElement.removeEventListener('webglcontextlost', handleLost);
      renderer.domElement.removeEventListener('webglcontextrestored', handleRestored);
      releasePointerLockIfOwned();
      particles.dispose();
      factory.dispose();
      livingVisuals.dispose();
      rig.geometries.forEach((g) => g.dispose());
      rig.materials.forEach((m) => m.dispose());
      course.disposables.geometries.forEach((g) => g.dispose());
      course.disposables.materials.forEach((m) => m.dispose());
      course.disposables.textures.forEach((t) => t.dispose());
      contactShadowGeo.dispose();
      contactShadowMat.dispose();
      shadowTex.dispose();
      sphereGizmoGeo.dispose();
      sphereGizmoMat.dispose();
      ps1Pass.dispose();
      envTex.dispose();
      renderer.dispose();
    };
  }, [simRef, configRef, cameraSettingsRef]);

  const handleInteractStation = (itemId: string) => {
    proceduralAudio.unlock();
    triggerInteractable(simRef.current, itemId, configRef.current);
    onHudUpdate(buildHudSnapshot(simRef.current));
  };

  const activeClipMeta = hud.activeClipId ? ANIMATION_CLIP_MAP.get(hud.activeClipId) : null;
  const worldInteractables = simRef.current.interactables;
  const showGameplayHud = gameMode === 'playing' && studioDrawer === 'none';
  const glyphs = getInputGlyphs(inputDevice, gamepadProfile);

  return (
    <div className="fixed inset-0 h-screen w-screen overflow-hidden bg-black">
      <div ref={mountRef} className="h-full w-full touch-none" />

      {/* Zero-GC directional speed vignette driven by angular velocity during Slerp camera snaps */}
      <div
        ref={blurOverlayRef}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-10"
        style={{
          opacity: 0,
          background:
            'linear-gradient(90deg, rgba(0,0,0,0.44) 0%, rgba(0,0,0,0) 18%, rgba(0,0,0,0) 82%, rgba(0,0,0,0.44) 100%)',
        }}
      />

      {contextLost && (
        <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/95 text-[#f2f2ef]">
          <div className="border border-[#f2f2ef] bg-black px-6 py-5 text-center font-mono">
            <h2 className="text-base font-bold tracking-wider text-[#e24a38]">
              [CHYBA: WEBGL KONTEXT PŘERUŠEN]
            </h2>
            <p className="mt-1 text-xs text-[#9a9a94]">
              Obnovte stránku pro znovunačtení 3D scény.
            </p>
          </div>
        </div>
      )}

      {/* World-space clickable (E) interaction buttons styled as tactile beige/red keycaps */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-label="Interakční body ve scéně">
        {worldInteractables.map((item) => {
          const isNear = hud.nearestInteractable?.id === item.id;
          const isDone = hud.completedStationIds.includes(item.id);
          const tag = isDone && !isNear
            ? 'OK'
            : inputDevice === 'touch'
              ? 'TAP'
              : glyphs.interactShort;
          return (
            <button
              key={item.id}
              type="button"
              ref={(el) => {
                promptBtnRefs.current[item.id] = el;
              }}
              onClick={(e) => {
                e.currentTarget.blur();
                handleInteractStation(item.id);
              }}
              className={`absolute top-0 left-0 inline-flex items-center gap-1.5 border px-1.5 py-0.5 font-mono text-[11px] whitespace-nowrap transition-colors ${
                isNear
                  ? 'border-[#f59e0b] bg-[#f59e0b] text-black font-bold'
                  : isDone
                    ? 'border-[#7ee787] bg-black/90 text-[#7ee787]'
                    : 'border-[#f2f2ef] bg-black/90 text-[#f2f2ef] hover:border-[#f59e0b]'
              }`}
              style={{ opacity: 0 }}
            >
              <span
                className={`px-1 text-[10px] font-bold ${
                  isNear
                    ? 'keycap-red'
                    : isDone
                      ? 'bg-[#7ee787] text-black'
                      : 'keycap'
                }`}
              >
                {tag}
              </span>
              <span>{isNear ? item.actionLabel : item.label}</span>
            </button>
          );
        })}
      </div>

      {/* Top-Left DOS / Norton Commander Wireframe Telemetry HUD */}
      {showGameplayHud && (
        <div className="pointer-events-none absolute top-3 left-3 z-20 flex flex-col gap-1.5">
          <div className="relative min-w-[266px] max-w-[320px] border border-[#f2f2ef] bg-black/92 font-mono text-[11px] leading-snug text-[#f2f2ef]">
            {/* Inline timer on top white rule */}
            <span className="absolute -top-[9px] right-2.5 bg-black px-1.5 text-[11px] font-bold text-white tabular-nums">
              {formatTime(hud.courseTimer)}
            </span>

            {/* Header state row */}
            <div className="flex items-center justify-between gap-2 border-b border-[#f2f2ef] px-2.5 pb-1.5 pt-2">
              <span className="bg-[#f59e0b] px-1.5 py-0.5 font-bold text-black">
                [{buildMode ? 'stavba.exe' : `${(STATE_LABELS[hud.activeState] ?? hud.activeState).toLowerCase()}.exe`}]
              </span>
              <span className="truncate text-[10px] text-[#f2f2ef] tabular-nums">
                {buildMode && hoverCell
                  ? `X:${hoverCell.x.toFixed(0)} Z:${hoverCell.z.toFixed(0)}`
                  : activeClipMeta
                    ? activeClipMeta.name
                    : '--STAV->'}
              </span>
            </div>

            {/* Segmented block meters + numeric readouts */}
            <div className="space-y-1.5 border-b border-[#f2f2ef] px-2.5 py-2 tabular-nums">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#f2f2ef]">Úkoly:</span>
                <div className="flex items-center gap-1.5">
                  <SegmentedBar value={hud.completedCount} max={hud.totalStations} segments={12} tone="amber" heightClass="h-[11px]" />
                  <span className="text-[10px] text-white">{hud.completedCount}/{hud.totalStations}</span>
                </div>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#f2f2ef]">Tah:</span>
                <div className="flex items-center gap-1.5">
                  <SegmentedBar value={hud.worldSpeedMs} max={6.5} segments={12} tone="white" heightClass="h-[11px]" />
                  <span className="text-[10px] text-white">{hud.worldSpeedMs.toFixed(1)}</span>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-x-2 border-t border-dashed border-[#5c5c57] pt-1.5 text-[10px]">
                <div>
                  <span className="text-[#9a9a94]">ZEM: </span>
                  <span className={hud.isGrounded ? 'font-bold text-[#7ee787]' : 'font-bold text-[#f59e0b]'}>
                    {hud.isGrounded ? 'ANO' : 'NE'}
                  </span>
                </div>
                <div>
                  <span className="text-[#9a9a94]">Y: </span>
                  <span className="text-white">{hud.elevation.toFixed(2)}m</span>
                </div>
                <div>
                  <span className="text-[#9a9a94]">SZ: </span>
                  <span className="text-white">{orthoSizeDisplay.toFixed(1)}</span>
                </div>
              </div>
            </div>

            {/* Bottom DOS path line */}
            <div className="flex items-center justify-between gap-2 px-2.5 py-1 text-[10px] text-white">
              <span className="truncate">
                {hud.isIndoor
                  ? 'C:\\RIG\\FPW_INTERIER'
                  : `C:\\RIG\\${hud.surfaceName.toUpperCase().replace(/\s+/g, '_')}`}
              </span>
              <span className="shrink-0 text-[#9a9a94] tabular-nums">
                {placedBuildings.length > 0
                  ? `OBJ:${placedBuildings.length}`
                  : `${ISO_PROJECTIONS[cameraSettings.isoProjection].elevationDeg.toFixed(0)}°`}
              </span>
            </div>
          </div>

          {hud.lastEventTag && (
            <div className="inline-flex w-fit items-center gap-1.5 border border-[#f2f2ef] bg-black/92 px-2.5 py-0.5 font-mono text-[10px]">
              <span className="text-[#9a9a94]">EVT:</span>
              <span className="font-bold text-[#f59e0b]">{hud.lastEventTag}</span>
            </div>
          )}

          {toastMsg && (
            <div className="inline-flex w-fit items-center gap-1.5 border border-[#f59e0b] bg-black/92 px-2.5 py-0.5 font-mono text-[10px] font-bold text-[#f59e0b]">
              [{toastMsg}]
            </div>
          )}
        </div>
      )}

      {/* Minimal First-Person crosshair while indoors */}
      {showGameplayHud && hud.isIndoor && !buildMode && (
        <div className="pointer-events-none fixed inset-0 z-20 flex items-center justify-center" aria-hidden="true">
          <span className="font-mono text-base font-bold text-[#f59e0b] select-none">+</span>
        </div>
      )}

      {/* Top-right Mechanical Keycap Camera Rotator (or FPW badge when indoors) */}
      {showGameplayHud && (
        <div className="pointer-events-none absolute top-[56px] right-3 z-20 flex flex-col items-end gap-1.5">
          {hud.isIndoor ? (
            <div
              className="pointer-events-auto flex items-center gap-2 border border-[#f2f2ef] bg-black/92 px-2.5 py-1.5 font-mono text-[11px] font-bold text-white"
              aria-label="Pohled z první osoby aktivní"
            >
              <span className="bg-[#f59e0b] px-1.5 py-0.5 text-black">[FPW]</span>
              <span>INTERIÉR</span>
            </div>
          ) : (
            <div className="pointer-events-auto flex items-center gap-1 rounded-none border border-black bg-[#171715] p-1">
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  handleFocusHome();
                }}
                title="Zaměřit zpět na postavu (Home)"
                aria-label="Zaměřit zpět na postavu"
                className="keycap h-8 px-2 text-[10px]"
              >
                HOME
              </button>

              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  setIsoAngleIndex((prev) => wrapIsoAngleIndex(prev - 1));
                }}
                title="Otočit kameru o 90° vlevo (Z)"
                aria-label="Otočit kameru o 90° vlevo"
                className="keycap h-8 w-8 text-xs"
              >
                &lt;
              </button>

              <div
                className="flex h-8 min-w-[74px] flex-col items-center justify-center border border-[#5c5c57] bg-black px-1.5 leading-none select-none"
                aria-label="Izometrická kamera — otočení o 90°"
              >
                <span className="text-[11px] font-bold text-white tabular-nums">
                  {ISOMETRIC_ANGLES[isoAngleIndex].label} {ISOMETRIC_ANGLES[isoAngleIndex].compass}
                </span>
                <span className="mt-0.5 text-[8px] text-[#f59e0b]">ISO Z/X</span>
              </div>

              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  setIsoAngleIndex((prev) => wrapIsoAngleIndex(prev + 1));
                }}
                title="Otočit kameru o 90° vpravo (X)"
                aria-label="Otočit kameru o 90° vpravo"
                className="keycap h-8 w-8 text-xs"
              >
                &gt;
              </button>
            </div>
          )}

          {/* Tactile Keycap Build Palette */}
          {buildMode && (
            <div className="pointer-events-auto flex flex-wrap items-center gap-1 border border-black bg-[#171715] p-1 font-mono text-[10px]">
              {BUILD_ITEMS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  tabIndex={-1}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    setBuildItem(item.id);
                  }}
                  className={`h-8 px-2 whitespace-nowrap ${
                    buildItem === item.id ? 'keycap-amber' : 'keycap'
                  }`}
                >
                  {item.shortLabel}
                </button>
              ))}
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  setBuildRotation((prev) => wrapIsoAngleIndex(prev + 1));
                }}
                title="Otočit náhled o 90° (R)"
                className="keycap h-8 px-2"
              >
                R:{buildRotation * 90}°
              </button>
              {placedBuildings.length > 0 && (
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    setPlacedBuildings([]);
                  }}
                  title="Vymazat postavené objekty"
                  className="keycap-red h-8 px-2"
                >
                  DEL
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* Contextual Center-Top Prompt */}
      {showGameplayHud && !buildMode && hud.nearestInteractable && (
        <div className="pointer-events-none absolute top-3 left-1/2 z-20 -translate-x-1/2">
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              handleInteractStation(hud.nearestInteractable!.id);
            }}
            className="pointer-events-auto inline-flex items-center gap-2 border border-[#f2f2ef] bg-black/94 px-3 py-1.5 font-mono text-xs text-white transition-colors hover:border-[#f59e0b]"
          >
            <span className="keycap-red px-2 py-0.5 text-[11px]">
              {inputDevice === 'touch' ? 'TAP' : glyphs.interactShort}
            </span>
            <span className="font-bold text-[#f59e0b] whitespace-nowrap">
              {hud.nearestInteractable.actionLabel}
            </span>
            <span className="text-[#5c5c57]">|</span>
            <span className="text-[#f2f2ef] whitespace-nowrap">{hud.nearestInteractable.label}</span>
          </button>
        </div>
      )}

      {/* Multi-Touch Virtual Joystick & Retro Mechanical Numpad Action Buttons */}
      <TouchControls
        touchInputRef={touchInputRef}
        visible={showGameplayHud && inputDevice === 'touch'}
        buildMode={buildMode}
        isCrouching={hud.isCrouching}
        hasNearInteractable={Boolean(hud.nearestInteractable)}
      />

      {/* Minimal Bottom Hint Strip */}
      {showGameplayHud && (
        <div className="pointer-events-none absolute bottom-2.5 left-1/2 z-20 flex w-[min(1080px,96vw)] -translate-x-1/2 flex-col items-center">
          <div className="border border-[#f2f2ef] bg-black/92 px-3 py-1 text-center font-mono text-[10px] tracking-wide text-[#f2f2ef]">
            {buildMode
              ? glyphs.hintBuild
              : hud.isIndoor
                ? inputDevice === 'gamepad'
                  ? 'FPW · LS pohyb · RS rozhlížení · R3 vyrovnat · Dveře ven = ISO'
                  : inputDevice === 'touch'
                    ? 'FPW · Joystick pohyb · Táhnutí rozhlížení · Dveře ven = ISO'
                    : 'FPW · WASD pohyb · Myš (klik/táhnutí) rozhlížení · Z/X otočit · C podřep · Dveře ven = ISO'
                : glyphs.hintGameplay}
          </div>
        </div>
      )}
    </div>
  );
};
