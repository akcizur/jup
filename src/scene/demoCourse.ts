import * as THREE from 'three';
import { COURSE, type BuildingDef } from '../core/locomotion';
import { createPropPalette, createStreetLamp, type PropResources } from './proceduralProps';

export interface OccluderHandle {
  center: THREE.Vector3;
  radius: number;
  materials: THREE.MeshStandardMaterial[];
  opacity: number;
}

export interface BuildingDoorVisual {
  def: BuildingDef;
  leafL: THREE.Group;
  leafR: THREE.Group;
  leafW: number;
  statusMat: THREE.MeshStandardMaterial;
  openAmount: number;
}

export interface DemoCourseHandles {
  group: THREE.Group;
  doorPivot: THREE.Group;
  leverPivot: THREE.Group;
  dummyPivot: THREE.Group;
  buttonCap: THREE.Mesh;
  buttonMat: THREE.MeshStandardMaterial;
  leverTipMat: THREE.MeshStandardMaterial;
  pickupCrate: THREE.Group;
  pickupHomePos: THREE.Vector3;
  buildingDoorL: THREE.Group;
  buildingDoorR: THREE.Group;
  buildingDoorStatusMat: THREE.MeshStandardMaterial;
  buildingDoors: BuildingDoorVisual[];
  buildingInteriorLights: THREE.PointLight[];
  occluders: OccluderHandle[];
  disposables: {
    geometries: THREE.BufferGeometry[];
    materials: THREE.Material[];
    textures: THREE.Texture[];
  };
}

function createPanelFacadeTexture(baseHex = '#8d96a2'): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);

  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 600; i++) {
    const x = Math.floor(rand() * size);
    const y = Math.floor(rand() * size);
    const w = 2 + Math.floor(rand() * 7);
    const h = 2 + Math.floor(rand() * 6);
    ctx.fillStyle = rand() > 0.5 ? 'rgba(225,232,240,0.06)' : 'rgba(24,32,42,0.08)';
    ctx.fillRect(x, y, w, h);
  }

  ctx.strokeStyle = 'rgba(38, 46, 56, 0.55)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(0, 1);
  ctx.lineTo(size, 1);
  ctx.moveTo(1, 0);
  ctx.lineTo(1, size);
  ctx.moveTo(size / 2, 0);
  ctx.lineTo(size / 2, size);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createShopSignTexture(text: string, bg: string, fg: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 96;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = fg;
  ctx.lineWidth = 6;
  ctx.strokeRect(6, 6, canvas.width - 12, canvas.height - 12);
  ctx.fillStyle = fg;
  ctx.font = 'bold 54px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, canvas.width / 2, canvas.height / 2 + 2);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createAsphaltTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#2d333c';
  ctx.fillRect(0, 0, size, size);

  let seed = 4242;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 1100; i++) {
    const x = Math.floor(rand() * size);
    const y = Math.floor(rand() * size);
    const a = 0.05 + rand() * 0.06;
    ctx.fillStyle = rand() > 0.5 ? `rgba(180,192,208,${a})` : `rgba(12,16,22,${a})`;
    ctx.fillRect(x, y, 2, 2);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(22, 2);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createGroundLotTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#3c4b3e';
  ctx.fillRect(0, 0, size, size);

  let seed = 777;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 900; i++) {
    const x = Math.floor(rand() * size);
    const y = Math.floor(rand() * size);
    const s = 3 + Math.floor(rand() * 7);
    ctx.fillStyle = rand() > 0.45 ? 'rgba(92,110,88,0.12)' : 'rgba(36,46,38,0.16)';
    ctx.fillRect(x, y, s, s);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(26, 26);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Single-story Czech sídliště:
 * - 4 ground-floor-only residential panel houses (Panelák A enterable into FPW; B, C, D exterior)
 * - 3 enterable single-story shops: POTRAVINY, PEKÁRNA, LÉKÁRNA
 * - Straight 2-lane asphalt road, 2 zebra crosswalks, sidewalks, benches, trees, trash bins, street lamps
 */
export function buildDemoCourse(_maxAnisotropy: number): DemoCourseHandles {
  const group = new THREE.Group();
  group.name = 'SidlisteMap';

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };
  const trackTex = <T extends THREE.Texture>(t: T): T => {
    textures.push(t);
    return t;
  };

  const propRes: PropResources = { geometries, materials };
  const pal = createPropPalette(propRes);

  const addBox = (
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    mat: THREE.Material,
    cast = true,
    receive = true,
    parent: THREE.Object3D = group
  ) => {
    const mesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, h, d)), mat);
    mesh.position.set(x, y, z);
    mesh.castShadow = cast;
    mesh.receiveShadow = receive;
    parent.add(mesh);
    return mesh;
  };

  // --- Shared Materials ---
  const groundTex = trackTex(createGroundLotTexture());
  const asphaltTex = trackTex(createAsphaltTexture());
  const panelTex = trackTex(createPanelFacadeTexture('#8d96a2'));
  const shopTex = trackTex(createPanelFacadeTexture('#9fa5a0'));

  const groundMat = trackMat(new THREE.MeshStandardMaterial({ map: groundTex, roughness: 0.96, flatShading: true }));
  const asphaltMat = trackMat(new THREE.MeshStandardMaterial({ map: asphaltTex, roughness: 0.9, flatShading: true }));
  const lanePaintMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xe6e8eb, roughness: 0.72, flatShading: true }));
  const sidewalkMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x7c848e, roughness: 0.88, flatShading: true }));
  const curbMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x9aa2ab, roughness: 0.86, flatShading: true }));
  const roofMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x3b4149, roughness: 0.92, flatShading: true }));
  const plinthMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x555d66, roughness: 0.9, flatShading: true }));
  const frameDarkMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x262d36, roughness: 0.45, metalness: 0.72, flatShading: true }));
  const woodMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x7c5538, roughness: 0.82, flatShading: true }));
  const trunkMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x4b3b2e, roughness: 0.94, flatShading: true }));
  const foliageDarkMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x2f4d39, roughness: 0.92, flatShading: true }));
  const foliageLightMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x3e6145, roughness: 0.92, flatShading: true }));
  const interiorFloorMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x70695f, roughness: 0.84, flatShading: true }));
  const mailboxMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x5c6876, roughness: 0.42, metalness: 0.65, flatShading: true }));
  const pharmacyCrossMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x46e09a, emissive: 0x1cb872, emissiveIntensity: 1.5, roughness: 0.25 })
  );
  const windowWarmMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xffebb8, emissive: 0xffb85c, emissiveIntensity: 1.05, roughness: 0.25 })
  );
  const windowDimMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x3b4d63, emissive: 0x1e2c3d, emissiveIntensity: 0.25, roughness: 0.25, metalness: 0.5 })
  );
  const amberGlowMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xffe4b3, emissive: 0xffaa44, emissiveIntensity: 1.35, roughness: 0.22 })
  );

  // --- 1. Ground Lot ---
  const groundMesh = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(160, 160)), groundMat);
  groundMesh.rotation.x = -Math.PI / 2;
  groundMesh.receiveShadow = true;
  group.add(groundMesh);

  // --- 2. Straight 2-Lane Road, Sidewalks, Curbs & 2 Crosswalks ---
  const road = COURSE.road;
  const swN = COURSE.sidewalkNorth;
  const swS = COURSE.sidewalkSouth;
  const roadLen = 140;

  addBox(roadLen, 0.04, road.width, 0, 0.005, road.centerZ, asphaltMat, false, true);
  // Edge lines
  addBox(roadLen, 0.01, 0.1, 0, 0.031, road.zMin + 0.24, lanePaintMat, false, true);
  addBox(roadLen, 0.01, 0.1, 0, 0.031, road.zMax - 0.24, lanePaintMat, false, true);
  // Dashed center line
  for (let dx = -64; dx <= 64; dx += 4.2) {
    const nearCw = road.crosswalkXs.some((cx) => Math.abs(dx - cx) < road.crosswalkHalfX + 1.3);
    if (nearCw) continue;
    addBox(1.9, 0.012, 0.14, dx, 0.032, road.centerZ, lanePaintMat, false, true);
  }
  // 2 Zebra Crosswalks
  for (const cx of road.crosswalkXs) {
    for (let s = 0; s < 6; s++) {
      const sz = road.zMin + 0.58 + s * 0.89;
      addBox(road.crosswalkHalfX * 2, 0.014, 0.42, cx, 0.033, sz, lanePaintMat, false, true);
    }
  }
  // Curbs & Sidewalks / Courtyard Plaza
  addBox(roadLen, 0.14, 0.22, 0, 0.07, road.zMin - 0.11, curbMat, true, true);
  addBox(roadLen, 0.14, 0.22, 0, 0.07, road.zMax + 0.11, curbMat, true, true);
  addBox(roadLen, 0.08, swN.zMax - swN.zMin - 0.22, 0, 0.04, (swN.zMin + swN.zMax - 0.22) * 0.5, sidewalkMat, false, true);
  addBox(roadLen, 0.08, swS.zMax - swS.zMin - 0.22, 0, 0.04, (swS.zMin + swS.zMax + 0.22) * 0.5, sidewalkMat, false, true);

  // --- 3. Helper to add recessed windows ---
  const addWindow = (x: number, y: number, z: number, rotY: number, w: number, h: number, lit = true) => {
    const wg = new THREE.Group();
    wg.position.set(x, y, z);
    wg.rotation.y = rotY;
    addBox(w + 0.14, h + 0.14, 0.08, 0, 0, 0.02, frameDarkMat, false, false, wg);
    addBox(w, h, 0.05, 0, 0, 0.05, lit ? windowWarmMat : windowDimMat, false, false, wg);
    addBox(0.06, h, 0.07, 0, 0, 0.06, frameDarkMat, false, false, wg);
    addBox(w + 0.22, 0.08, 0.18, 0, -h * 0.5 - 0.07, 0.08, curbMat, true, true, wg);
    group.add(wg);
  };

  // --- 4. Build ALL 7 Single-Story Buildings (4 Paneláky + 3 Shops) ---
  const buildingDoors: BuildingDoorVisual[] = [];
  const buildingInteriorLights: THREE.PointLight[] = [];
  const occluders: OccluderHandle[] = [];

  for (const b of COURSE.buildings) {
    const bW = b.xMax - b.xMin;
    const bD = b.zMax - b.zMin;
    const bCX = (b.xMin + b.xMax) * 0.5;
    const bCZ = (b.zMin + b.zMax) * 0.5;
    const bT = b.wallThickness;
    const bH = b.height;
    const isShop = b.kind !== 'panelak';
    const frontIsSouth = b.doorSide === 'south';
    const frontZ = frontIsSouth ? b.zMax : b.zMin;
    const frontSign = frontIsSouth ? 1 : -1;
    const frontRotY = frontIsSouth ? 0 : Math.PI;

    // Dedicated front-wall material per enterable building so occlusion fades cleanly
    const wallMat = trackMat(
      new THREE.MeshStandardMaterial({
        map: isShop ? shopTex : panelTex,
        roughness: 0.86,
        metalness: 0.05,
        flatShading: true,
      })
    );
    const frontWallMat = b.enterable
      ? trackMat(
          new THREE.MeshStandardMaterial({
            map: isShop ? shopTex : panelTex,
            roughness: 0.86,
            metalness: 0.05,
            flatShading: true,
          })
        )
      : wallMat;
    const bRoofMat = b.enterable
      ? trackMat(new THREE.MeshStandardMaterial({ color: 0x3b4149, roughness: 0.92, flatShading: true }))
      : roofMat;

    // Ground slab & plinth
    addBox(bW - 0.1, 0.06, bD - 0.1, bCX, 0.03, bCZ, interiorFloorMat, false, true);
    if (!b.enterable) {
      // Solid exterior single-story building box
      addBox(bW, bH, bD, bCX, bH * 0.5, bCZ, wallMat, true, true);
      addBox(bW + 0.14, 0.3, bD + 0.14, bCX, 0.15, bCZ, plinthMat, true, true);
      // Canopy + solid door graphic on front facade
      addBox(2.2, 0.14, 0.95, b.doorXCenter, 2.55, frontZ + frontSign * 0.48, curbMat, true, true);
      addBox(1.6, 2.2, 0.08, b.doorXCenter, 1.1, frontZ + frontSign * 0.04, frameDarkMat, false, false);
      // Windows across front facade
      for (const wx of [b.xMin + 1.8, b.xMax - 1.8]) {
        addWindow(wx, 1.65, frontZ + frontSign * 0.02, frontRotY, 1.65, 1.15, (Math.round(wx) % 2 === 0));
      }
      // Subtle back windows
      addWindow(bCX - 2.0, 1.65, (frontIsSouth ? b.zMin : b.zMax) - frontSign * 0.02, frontRotY + Math.PI, 1.4, 1.05, true);
      addWindow(bCX + 2.0, 1.65, (frontIsSouth ? b.zMin : b.zMax) - frontSign * 0.02, frontRotY + Math.PI, 1.4, 1.05, false);
    } else {
      // Enterable single-story building (Panelák A + 3 shops!)
      // Side & back walls
      addBox(bT, bH, bD, b.xMin, bH * 0.5, bCZ, wallMat, true, true);
      addBox(bT, bH, bD, b.xMax, bH * 0.5, bCZ, wallMat, true, true);
      const backZ = frontIsSouth ? b.zMin : b.zMax;
      addBox(bW + bT, bH, bT, bCX, bH * 0.5, backZ, wallMat, true, true);

      // Front wall split around automatic sliding double doors
      const dh = b.doorOpeningHalfWidth;
      const leftW = b.doorXCenter - dh - b.xMin;
      const rightW = b.xMax - (b.doorXCenter + dh);
      addBox(leftW, bH, bT, b.xMin + leftW * 0.5, bH * 0.5, frontZ, frontWallMat, true, true);
      addBox(rightW, bH, bT, b.xMax - rightW * 0.5, bH * 0.5, frontZ, frontWallMat, true, true);
      const overH = bH - b.doorHeight;
      addBox(dh * 2 + 0.06, overH, bT, b.doorXCenter, b.doorHeight + overH * 0.5, frontZ, frontWallMat, true, true);

      // Door frame + canopy + amber porch tube
      addBox(bT + 0.12, b.doorHeight + 0.06, 0.12, b.doorXCenter - dh, (b.doorHeight + 0.06) * 0.5, frontZ, frameDarkMat);
      addBox(bT + 0.12, b.doorHeight + 0.06, 0.12, b.doorXCenter + dh, (b.doorHeight + 0.06) * 0.5, frontZ, frameDarkMat);
      addBox(dh * 2 + 0.24, 0.14, bT + 0.16, b.doorXCenter, b.doorHeight + 0.07, frontZ, frameDarkMat);
      addBox(dh * 2 + 1.1, 0.14, 1.15, b.doorXCenter, b.doorHeight + 0.28, frontZ + frontSign * 0.58, curbMat, true, true);
      addBox(dh * 2 + 0.1, 0.05, 0.16, b.doorXCenter, b.doorHeight + 0.19, frontZ + frontSign * 0.48, amberGlowMat, false, false);

      // Status LED bar above doorway
      const statusMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xf59e0b,
          emissive: 0xd97706,
          emissiveIntensity: 1.0,
          roughness: 0.25,
        })
      );
      addBox(1.05, 0.08, 0.08, b.doorXCenter, b.doorHeight + 0.46, frontZ + frontSign * 0.16, statusMat, false, false);
      addBox(1.05, 0.08, 0.08, b.doorXCenter, b.doorHeight + 0.46, frontZ - frontSign * 0.16, statusMat, false, false);

      // Twin sliding glass leaves
      const leafW = dh - 0.02;
      const leafH = b.doorHeight - 0.06;
      const buildLeaf = (side: -1 | 1) => {
        const leaf = new THREE.Group();
        leaf.position.set(b.doorXCenter + side * (leafW * 0.5), leafH * 0.5 + 0.03, frontZ - frontSign * 0.17);
        addBox(leafW, 0.1, 0.055, 0, -leafH * 0.5 + 0.05, 0, frameDarkMat, true, true, leaf);
        addBox(leafW, 0.1, 0.055, 0, leafH * 0.5 - 0.05, 0, frameDarkMat, true, true, leaf);
        addBox(0.09, leafH, 0.055, -leafW * 0.5 + 0.045, 0, 0, frameDarkMat, true, true, leaf);
        addBox(0.09, leafH, 0.055, leafW * 0.5 - 0.045, 0, 0, frameDarkMat, true, true, leaf);
        const glass = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(leafW - 0.16, leafH - 0.18, 0.022)), pal.glassDark);
        leaf.add(glass);
        addBox(0.04, 0.3, 0.09, -side * (leafW * 0.5 - 0.14), 0.02, 0, pal.amber, false, false, leaf);
        group.add(leaf);
        return leaf;
      };
      const leafL = buildLeaf(-1);
      const leafR = buildLeaf(1);
      buildingDoors.push({ def: b, leafL, leafR, leafW, statusMat, openAmount: 0 });

      // Interior ceiling lamp & warm PointLight
      addBox(1.1, 0.06, 0.28, bCX, bH - 0.08, bCZ, amberGlowMat, false, false);
      const pt = new THREE.PointLight(b.kind === 'lekarna' ? 0xd9fff0 : 0xffbb66, 13, 10, 1.5);
      pt.position.set(bCX, bH - 0.55, bCZ);
      group.add(pt);
      buildingInteriorLights.push(pt);

      // Front storefront windows
      const winZ = frontZ + frontSign * (bT * 0.5 + 0.01);
      addWindow(b.xMin + 1.5, 1.48, winZ, frontRotY, 1.45, 1.25, true);
      addWindow(b.xMax - 1.5, 1.48, winZ, frontRotY, 1.45, 1.25, true);

      // Interior furniture synced to b.interiorObstacles
      if (b.kind === 'panelak') {
        addBox(0.55, 1.35, 2.6, -13.8, 0.675, -6.7, mailboxMat, true, true);
        addBox(0.95, 0.78, 1.9, -5.3, 0.39, -7.3, woodMat, true, true);
      } else if (b.kind === 'potraviny') {
        addBox(3.8, 0.92, 0.68, -0.2, 0.46, -7.8, woodMat, true, true);
        addBox(0.85, 1.65, 1.7, 2.7, 0.825, -5.85, mailboxMat, true, true);
      } else if (b.kind === 'pekarna') {
        addBox(4.5, 0.92, 0.68, 8.25, 0.46, -7.72, woodMat, true, true);
        // Golden bread tray display
        addBox(1.8, 0.14, 0.42, 7.6, 0.99, -7.72, amberGlowMat, false, false);
      } else if (b.kind === 'lekarna') {
        const cleanWhiteMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xe2ece8, roughness: 0.5, flatShading: true }));
        addBox(5.0, 0.92, 0.72, -1.5, 0.46, 14.75, cleanWhiteMat, true, true);
      }

      // Isometric occlusion fade for front wall & roof
      occluders.push({
        center: new THREE.Vector3(bCX, bH * 0.5, frontZ),
        radius: Math.max(bW, bD) * 0.55,
        materials: [frontWallMat, bRoofMat],
        opacity: 1,
      });
    }

    // Flat roof & concrete parapet rim (strictly 1-story height)
    addBox(bW + 0.36, 0.2, bD + 0.36, bCX, bH + 0.1, bCZ, bRoofMat, true, true);
    addBox(bW + 0.36, 0.28, 0.16, bCX, bH + 0.32, b.zMin - 0.1, curbMat, true, true);
    addBox(bW + 0.36, 0.28, 0.16, bCX, bH + 0.32, b.zMax + 0.1, curbMat, true, true);
    addBox(0.16, 0.28, bD + 0.36, b.xMin - 0.1, bH + 0.32, bCZ, curbMat, true, true);
    addBox(0.16, 0.28, bD + 0.36, b.xMax + 0.1, bH + 0.32, bCZ, curbMat, true, true);

    // Shop-specific colorful striped awning + crisp signboard!
    if (isShop) {
      const awningColor =
        b.kind === 'potraviny' ? 0x2e7a4f : b.kind === 'pekarna' ? 0xc97b2c : 0x288578;
      const signBg =
        b.kind === 'potraviny' ? '#1f5e3b' : b.kind === 'pekarna' ? '#8f4d14' : '#185e55';
      const signFg =
        b.kind === 'potraviny' ? '#eafce8' : b.kind === 'pekarna' ? '#fff3cf' : '#e6fff9';
      const label =
        b.kind === 'potraviny' ? 'POTRAVINY' : b.kind === 'pekarna' ? 'PEKÁRNA' : 'LÉKÁRNA';

      const awningMat = trackMat(new THREE.MeshStandardMaterial({ color: awningColor, roughness: 0.78, flatShading: true }));
      const awning = addBox(bW - 0.4, 0.12, 1.05, bCX, b.doorHeight + 0.22, frontZ + frontSign * 0.62, awningMat, true, true);
      awning.rotation.x = frontSign * 0.16;

      const signTex = trackTex(createShopSignTexture(label, signBg, signFg));
      const signMat = trackMat(new THREE.MeshStandardMaterial({ map: signTex, emissiveMap: signTex, emissive: 0xffffff, emissiveIntensity: 0.35, roughness: 0.4 }));
      const signBoard = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.8, 0.72, 0.1)), signMat);
      signBoard.position.set(bCX, bH + 0.05, frontZ + frontSign * (bT * 0.5 + 0.16));
      signBoard.rotation.y = frontRotY;
      group.add(signBoard);

      // Glowing pharmacy cross sign projecting cleanly from Lékárna
      if (b.kind === 'lekarna') {
        addBox(0.18, 0.66, 0.1, b.xMax - 0.4, bH + 0.75, frontZ - 0.25, pharmacyCrossMat, false, false);
        addBox(0.66, 0.18, 0.1, b.xMax - 0.4, bH + 0.75, frontZ - 0.25, pharmacyCrossMat, false, false);
      }
    }
  }

  // --- 5. Sídliště Street Furniture: Benches, Trash Bins, Street Lamps & Low-Poly Trees ---
  const addBench = (x: number, z: number, rotY = 0) => {
    const bg = new THREE.Group();
    bg.position.set(x, 0.04, z);
    bg.rotation.y = rotY;
    addBox(1.5, 0.08, 0.46, 0, 0.44, 0, woodMat, true, true, bg);
    addBox(1.5, 0.36, 0.07, 0, 0.7, -0.2, woodMat, true, true, bg);
    addBox(0.1, 0.44, 0.4, -0.62, 0.22, 0, frameDarkMat, true, true, bg);
    addBox(0.1, 0.44, 0.4, 0.62, 0.22, 0, frameDarkMat, true, true, bg);
    group.add(bg);
  };
  addBench(-3.4, -1.2, 0);
  addBench(4.5, -1.2, 0);
  addBench(3.4, 9.6, Math.PI);
  addBench(-6.4, 9.6, Math.PI);

  // Trash bins
  for (const [tx, tz] of [
    [-2.4, -1.2],
    [5.5, -1.2],
    [2.4, 9.6],
  ]) {
    addBox(0.32, 0.64, 0.32, tx, 0.36, tz, plinthMat, true, true);
    addBox(0.36, 0.08, 0.36, tx, 0.7, tz, frameDarkMat, true, true);
  }

  // 8 street lamps lighting both sidewalks & crosswalks
  const lampPlacements = [
    { x: -12.5, z: 1.0, rotY: 0 },
    { x: -6.0, z: 1.0, rotY: 0 },
    { x: 6.0, z: 1.0, rotY: 0 },
    { x: 14.0, z: 1.0, rotY: 0 },
    { x: -11.5, z: 7.8, rotY: Math.PI },
    { x: -4.2, z: 7.8, rotY: Math.PI },
    { x: 4.2, z: 7.8, rotY: Math.PI },
    { x: 12.5, z: 7.8, rotY: Math.PI },
  ];
  for (const lp of lampPlacements) {
    const lamp = createStreetLamp(propRes, pal);
    lamp.position.set(lp.x, 0.04, lp.z);
    lamp.rotation.y = lp.rotY;
    group.add(lamp);
  }
  const roadGlowW = new THREE.PointLight(0xffb562, 7.5, 16, 1.5);
  roadGlowW.position.set(-6.0, 3.6, 4.4);
  group.add(roadGlowW);
  const roadGlowE = new THREE.PointLight(0xffb562, 7.5, 16, 1.5);
  roadGlowE.position.set(6.0, 3.6, 4.4);
  group.add(roadGlowE);

  // Low-poly trees framing the sídliště green edges
  const treeSpots: Array<[number, number, number]> = [
    [-17.2, -5.5, 1.15],
    [-17.8, -1.8, 0.92],
    [-3.5, -9.8, 1.0],
    [4.5, -10.2, 1.2],
    [12.5, -10.0, 0.95],
    [22.5, -4.5, 1.15],
    [-20.5, 12.8, 1.1],
    [-5.8, 14.8, 0.95],
    [3.5, 14.5, 1.15],
    [18.2, 13.0, 1.05],
  ];
  for (const [tx, tz, sc] of treeSpots) {
    const tg = new THREE.Group();
    tg.position.set(tx, 0, tz);
    tg.scale.setScalar(sc);
    const trunk = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.14, 0.2, 1.8, 6)), trunkMat);
    trunk.position.y = 0.9;
    trunk.castShadow = true;
    tg.add(trunk);
    const crown1 = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(1.05, 1.9, 6)), foliageDarkMat);
    crown1.position.y = 2.3;
    crown1.castShadow = true;
    tg.add(crown1);
    const crown2 = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.75, 1.5, 6)), foliageLightMat);
    crown2.position.y = 3.25;
    crown2.castShadow = true;
    tg.add(crown2);
    group.add(tg);
  }

  // --- 6. Minimal Interactive Stations ---
  const buttonMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xb45309, emissiveIntensity: 0.7, roughness: 0.3 })
  );
  addBox(0.32, 1.25, 0.22, -7.8, 0.625, -3.1, frameDarkMat, true, true);
  const buttonCap = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.16, 0.08, 0.16)), buttonMat);
  buttonCap.position.set(-7.8, 0.96, -3.04);
  group.add(buttonCap);

  const leverTipMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xb45309, emissiveIntensity: 0.7, roughness: 0.3 })
  );
  addBox(0.4, 0.52, 0.22, 8.5, 1.15, -6.7, frameDarkMat, true, true);
  const leverPivot = new THREE.Group();
  leverPivot.position.set(8.5, 1.15, -6.58);
  addBox(0.05, 0.36, 0.05, 0, 0.16, 0, pal.steelMid, true, true, leverPivot);
  addBox(0.14, 0.1, 0.1, 0, 0.33, 0, leverTipMat, false, false, leverPivot);
  group.add(leverPivot);

  const pickupHomePos = new THREE.Vector3(-1.4, 0.26, -2.8);
  const pickupCrate = new THREE.Group();
  pickupCrate.position.copy(pickupHomePos);
  addBox(0.54, 0.5, 0.54, 0, 0, 0, woodMat, true, true, pickupCrate);
  addBox(0.56, 0.06, 0.12, 0, 0.24, 0, pal.amber, false, false, pickupCrate);
  group.add(pickupCrate);

  const primaryDoor = buildingDoors[0];
  return {
    group,
    doorPivot: new THREE.Group(),
    leverPivot,
    dummyPivot: new THREE.Group(),
    buttonCap,
    buttonMat,
    leverTipMat,
    pickupCrate,
    pickupHomePos,
    buildingDoorL: primaryDoor.leafL,
    buildingDoorR: primaryDoor.leafR,
    buildingDoorStatusMat: primaryDoor.statusMat,
    buildingDoors,
    buildingInteriorLights,
    occluders,
    disposables: { geometries, materials, textures },
  };
}
