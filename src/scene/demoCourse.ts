import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { COURSE } from '../core/locomotion';
import {
  createAirlockDoorPanel,
  createCalibrationPod,
  createCargoCrate,
  createCombatDummy,
  createConsoleKiosk,
  createHvacUnit,
  createLeverStation,
  createPropPalette,
  createStorageTank,
  createStreetLamp,
  type PropResources,
} from './proceduralProps';
import { createRampStripeTexture, createStudioFloorTexture } from './textures';

export interface OccluderHandle {
  center: THREE.Vector3;
  radius: number;
  materials: THREE.MeshStandardMaterial[];
  opacity: number;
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
  buildingInteriorLights: THREE.PointLight[];
  occluders: OccluderHandle[];
  disposables: { geometries: THREE.BufferGeometry[]; materials: THREE.Material[]; textures: THREE.Texture[] };
}

function addToBucket(
  bucket: THREE.BufferGeometry[],
  geo: THREE.BufferGeometry,
  x = 0,
  y = 0,
  z = 0,
  rx = 0,
  ry = 0,
  rz = 0
): void {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  geo.dispose();
  if (rx !== 0) g.rotateX(rx);
  if (ry !== 0) g.rotateY(ry);
  if (rz !== 0) g.rotateZ(rz);
  if (x !== 0 || y !== 0 || z !== 0) g.translate(x, y, z);
  if (g.hasAttribute('uv')) g.deleteAttribute('uv');
  if (!g.hasAttribute('normal')) g.computeVertexNormals();
  bucket.push(g);
}

function flushBucket(
  bucket: THREE.BufferGeometry[],
  material: THREE.Material,
  group: THREE.Group,
  geometries: THREE.BufferGeometry[],
  castShadow: boolean,
  receiveShadow: boolean
): void {
  if (bucket.length === 0) return;
  const merged = mergeGeometries(bucket, false);
  for (let i = 0; i < bucket.length; i++) bucket[i].dispose();
  if (!merged) return;
  geometries.push(merged);
  const mesh = new THREE.Mesh(merged, material);
  mesh.castShadow = castShadow;
  mesh.receiveShadow = receiveShadow;
  group.add(mesh);
}

/**
 * Twilight Industrial Motion-Capture Proving Ground with 100% original
 * procedurally generated multi-part 3D props fitted synchronously to exact
 * COURSE collision coordinates. Zero external GLBs, zero network requests.
 */
export function buildDemoCourse(maxAnisotropy: number): DemoCourseHandles {
  const group = new THREE.Group();
  group.name = 'DemoCourse';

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

  // Floor (extended beyond play zone for seamless horizon blend into #141b24 fog)
  const { map: floorMap, roughnessMap: floorRough } = createStudioFloorTexture(maxAnisotropy);
  trackTex(floorMap);
  trackTex(floorRough);

  const floorMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: floorMap,
      roughnessMap: floorRough,
      roughness: 0.84,
      metalness: 0.14,
    })
  );
  const floor = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(96, 96)), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  group.add(floor);

  // Structural materials (single MeshStandardMaterial family)
  const concreteMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x394556, roughness: 0.82, metalness: 0.12 })
  );
  const concreteLightMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x526278, roughness: 0.68, metalness: 0.22 })
  );
  const steelMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x1f2a38, roughness: 0.34, metalness: 0.82 })
  );
  const amberTrimMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      roughness: 0.34,
      metalness: 0.26,
      emissive: 0x92400e,
      emissiveIntensity: 0.4,
    })
  );
  const cyanGlowMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      roughness: 0.25,
      metalness: 0.1,
      emissive: 0x0284c7,
      emissiveIntensity: 1.25,
    })
  );
  const rampTex = trackTex(createRampStripeTexture(maxAnisotropy));
  const rampMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xffffff, map: rampTex, roughness: 0.72, metalness: 0.18 })
  );
  const padMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.88, metalness: 0.08 })
  );

  // Merge buckets for static architectural geometry
  const concreteBucket: THREE.BufferGeometry[] = [];
  const concreteLightBucket: THREE.BufferGeometry[] = [];
  const steelBucket: THREE.BufferGeometry[] = [];
  const amberBucket: THREE.BufferGeometry[] = [];
  const cyanBucket: THREE.BufferGeometry[] = [];
  const promptRingBucket: THREE.BufferGeometry[] = [];

  // 0. Perimeter deck curb framing playable arena (±12.15m)
  const bound = 12.15;
  const curbLen = bound * 2 + 0.5;
  const curbH = 0.2;
  const curbW = 0.38;
  addToBucket(concreteBucket, new THREE.BoxGeometry(curbLen, curbH, curbW), 0, curbH / 2, -bound);
  addToBucket(concreteBucket, new THREE.BoxGeometry(curbLen, curbH, curbW), 0, curbH / 2, bound);
  addToBucket(concreteBucket, new THREE.BoxGeometry(curbW, curbH, curbLen), -bound, curbH / 2, 0);
  addToBucket(concreteBucket, new THREE.BoxGeometry(curbW, curbH, curbLen), bound, curbH / 2, 0);

  // Steel inner lip along perimeter curb
  addToBucket(steelBucket, new THREE.BoxGeometry(bound * 2, 0.04, 0.07), 0, curbH + 0.01, -bound + 0.15);
  addToBucket(steelBucket, new THREE.BoxGeometry(bound * 2, 0.04, 0.07), 0, curbH + 0.01, bound - 0.15);
  addToBucket(steelBucket, new THREE.BoxGeometry(0.07, 0.04, bound * 2), -bound + 0.15, curbH + 0.01, 0);
  addToBucket(steelBucket, new THREE.BoxGeometry(0.07, 0.04, bound * 2), bound - 0.15, curbH + 0.01, 0);

  for (let d = -8; d <= 8; d += 4) {
    addToBucket(amberBucket, new THREE.BoxGeometry(1.1, 0.03, 0.08), d, curbH + 0.015, -bound);
    addToBucket(amberBucket, new THREE.BoxGeometry(1.1, 0.03, 0.08), d, curbH + 0.015, bound);
    addToBucket(amberBucket, new THREE.BoxGeometry(0.08, 0.03, 1.1), -bound, curbH + 0.015, d);
    addToBucket(amberBucket, new THREE.BoxGeometry(0.08, 0.03, 1.1), bound, curbH + 0.015, d);
  }

  // Central flat octagonal mocap compass pad at spawn (0, 0, 3.2)
  addToBucket(steelBucket, new THREE.RingGeometry(1.06, 1.24, 8), 0, 0.012, 3.2, -Math.PI / 2, Math.PI / 8, 0);
  addToBucket(cyanBucket, new THREE.RingGeometry(1.26, 1.32, 32), 0, 0.014, 3.2, -Math.PI / 2, 0, 0);
  addToBucket(amberBucket, new THREE.BoxGeometry(0.06, 0.016, 0.28), 0, 0.013, 3.2 - 1.48);
  addToBucket(amberBucket, new THREE.BoxGeometry(0.06, 0.016, 0.28), 0, 0.013, 3.2 + 1.48);
  addToBucket(amberBucket, new THREE.BoxGeometry(0.28, 0.016, 0.06), -1.48, 0.013, 3.2);
  addToBucket(amberBucket, new THREE.BoxGeometry(0.28, 0.016, 0.06), 1.48, 0.013, 3.2);

  // 1. Zvednutá plošina (Raised platform — EXACT flush bounds matching COURSE.platform)
  const p = COURSE.platform;
  const platW = p.xMax - p.xMin;
  const platD = p.zMax - p.zMin;
  const platCX = (p.xMin + p.xMax) / 2;
  const platCZ = (p.zMin + p.zMax) / 2;

  addToBucket(concreteBucket, new THREE.BoxGeometry(platW, p.topY - 0.08, platD), platCX, (p.topY - 0.08) / 2, platCZ);
  addToBucket(concreteLightBucket, new THREE.BoxGeometry(platW, 0.08, platD), platCX, p.topY - 0.04, platCZ);

  for (const px of [-2.4, 0, 2.4]) {
    addToBucket(steelBucket, new THREE.BoxGeometry(0.18, p.topY - 0.08, 0.1), px, (p.topY - 0.08) / 2, p.zMax + 0.02);
  }
  addToBucket(amberBucket, new THREE.BoxGeometry(5.5, 0.04, 0.06), 0, p.topY + 0.005, p.zMax + 0.02);
  addToBucket(cyanBucket, new THREE.BoxGeometry(5.5, 0.04, 0.04), 0, p.topY - 0.1, p.zMax + 0.03);

  // Industrial double-bar back safety railing strictly INSIDE gantry columns
  const railZ = p.zMin + 0.25;
  addToBucket(steelBucket, new THREE.BoxGeometry(8.9, 0.06, 0.06), 0, p.topY + 0.94, railZ);
  addToBucket(steelBucket, new THREE.BoxGeometry(8.9, 0.04, 0.04), 0, p.topY + 0.48, railZ);
  for (let rx = -4.4; rx <= 4.4; rx += 2.2) {
    addToBucket(steelBucket, new THREE.BoxGeometry(0.075, 0.94, 0.075), rx, p.topY + 0.47, railZ);
    addToBucket(amberBucket, new THREE.BoxGeometry(0.11, 0.035, 0.11), rx, p.topY + 0.02, railZ);
  }

  // 2. Rampa (Ramp wedge on west side)
  const r = COURSE.ramp;
  const rW = r.xMax - r.xMin;
  const rLen = r.zMax - r.zMin;
  const rampShape = new THREE.Shape();
  rampShape.moveTo(0, 0);
  rampShape.lineTo(rLen, 0);
  rampShape.lineTo(rLen, r.topY);
  rampShape.closePath();
  const rampGeo = new THREE.ExtrudeGeometry(rampShape, { depth: rW, bevelEnabled: false });
  addToBucket(concreteBucket, rampGeo, r.xMin, 0, r.zMax, 0, Math.PI / 2, 0);

  const slopeLen = Math.hypot(rLen, r.topY);
  const slopeAngle = Math.atan2(r.topY, rLen);
  const curbMidY = r.topY / 2 + 0.04;
  const curbMidZ = (r.zMin + r.zMax) / 2;
  addToBucket(steelBucket, new THREE.BoxGeometry(0.08, 0.1, slopeLen), r.xMin + 0.04, curbMidY, curbMidZ, slopeAngle, 0, 0);
  addToBucket(steelBucket, new THREE.BoxGeometry(0.08, 0.1, slopeLen), r.xMax - 0.04, curbMidY, curbMidZ, slopeAngle, 0, 0);

  const rampTop = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(rW - 0.16, slopeLen)), rampMat);
  rampTop.rotation.x = -Math.PI / 2 + slopeAngle;
  rampTop.position.set((r.xMin + r.xMax) / 2, r.topY / 2 + 0.012, (r.zMin + r.zMax) / 2);
  rampTop.receiveShadow = true;
  group.add(rampTop);

  // 3. Schody (7 discrete steps strictly matching sampleGround() heights & bounds)
  const s = COURSE.stairs;
  const sW = s.xMax - s.xMin;
  const sLen = s.zMax - s.zMin;
  const stepDepth = sLen / s.steps;
  const stepHeight = s.topY / s.steps;
  const sCX = (s.xMin + s.xMax) / 2;

  for (let i = 0; i < s.steps; i++) {
    const h = (i + 1) * stepHeight;
    const zCenter = s.zMax - (i + 0.5) * stepDepth;
    addToBucket(
      i % 2 === 0 ? concreteLightBucket : concreteBucket,
      new THREE.BoxGeometry(sW - 0.08, h, stepDepth),
      sCX,
      h / 2,
      zCenter
    );
    addToBucket(
      amberBucket,
      new THREE.BoxGeometry(sW - 0.12, 0.025, 0.045),
      sCX,
      h - 0.008,
      zCenter + stepDepth / 2 - 0.022
    );
  }
  addToBucket(steelBucket, new THREE.BoxGeometry(0.08, 0.12, slopeLen), s.xMin + 0.04, s.topY / 2 + 0.04, curbMidZ, slopeAngle, 0, 0);
  addToBucket(steelBucket, new THREE.BoxGeometry(0.08, 0.12, slopeLen), s.xMax - 0.04, s.topY / 2 + 0.04, curbMidZ, slopeAngle, 0, 0);

  // 4. Ovládací tlačítko (-2.8, 0, 2.0) — Original Console Kiosk + pressable buttonCap
  const kiosk = createConsoleKiosk(propRes, pal);
  kiosk.position.set(-2.8, 0, 2.0);
  group.add(kiosk);

  const buttonMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      roughness: 0.26,
      metalness: 0.22,
      emissive: 0xb45309,
      emissiveIntensity: 0.8,
    })
  );
  const buttonCap = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.072, 0.082, 0.055, 14)), buttonMat);
  buttonCap.position.set(-2.65, 0.96, 2.13);
  buttonCap.rotation.x = 0.24;
  group.add(buttonCap);

  // 5. Páka rampy (2.8, 0, 2.0) — Original Industrial Lever Station + articulated leverPivot
  const leverStation = createLeverStation(propRes, pal);
  leverStation.position.set(2.8, 0, 2.0);
  group.add(leverStation);

  const leverPivot = new THREE.Group();
  leverPivot.position.set(2.8, 0.72, 2.0);
  const leverShaft = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.024, 0.026, 0.36, 10)), pal.steelMid);
  leverShaft.position.y = 0.18;
  leverShaft.castShadow = true;
  leverPivot.add(leverShaft);
  const leverTipMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      roughness: 0.26,
      metalness: 0.22,
      emissive: 0xb45309,
      emissiveIntensity: 0.75,
    })
  );
  const leverHandle = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.064, 12, 10)), leverTipMat);
  leverHandle.position.y = 0.38;
  leverHandle.castShadow = true;
  leverPivot.add(leverHandle);
  group.add(leverPivot);

  // 6. Testovací bedna (0, 0, -3.2) — Original Tactical Cargo Crate
  const pickupCrate = new THREE.Group();
  pickupCrate.name = 'PickupCrate';
  const pickupHomePos = new THREE.Vector3(0, 0.26, -3.2);
  pickupCrate.position.copy(pickupHomePos);
  pickupCrate.add(createCargoCrate(propRes, pal));
  group.add(pickupCrate);

  // 7. Římsa plošiny (Grab bar brackets & amber bar centered on zMax=-6.0)
  addToBucket(steelBucket, new THREE.BoxGeometry(0.09, 0.14, 0.18), -0.74, p.topY - 0.18, p.zMax + 0.07);
  addToBucket(steelBucket, new THREE.BoxGeometry(0.09, 0.14, 0.18), 0.74, p.topY - 0.18, p.zMax + 0.07);
  addToBucket(amberBucket, new THREE.CylinderGeometry(0.034, 0.034, 1.62, 10), 0, p.topY - 0.18, p.zMax + 0.15, 0, 0, Math.PI / 2);

  // 8. Brána skluzu (-5.8, 0, -0.7)
  addToBucket(steelBucket, new THREE.CylinderGeometry(0.14, 0.2, 0.1, 8), -5.8 - 0.88, 0.05, -0.7);
  addToBucket(steelBucket, new THREE.CylinderGeometry(0.14, 0.2, 0.1, 8), -5.8 + 0.88, 0.05, -0.7);
  addToBucket(steelBucket, new THREE.BoxGeometry(0.13, 1.24, 0.13), -5.8 - 0.88, 0.62, -0.7);
  addToBucket(steelBucket, new THREE.BoxGeometry(0.13, 1.24, 0.13), -5.8 + 0.88, 0.62, -0.7);
  addToBucket(amberBucket, new THREE.BoxGeometry(1.94, 0.18, 0.22), -5.8, 1.12, -0.7);
  addToBucket(steelBucket, new THREE.BoxGeometry(1.98, 0.05, 0.24), -5.8, 1.22, -0.7);
  addToBucket(cyanBucket, new THREE.BoxGeometry(1.62, 0.03, 0.04), -5.8, 1.02, -0.58);

  // 9. Boxovací trenažér (4.9, 0, 0.65) — Original weighted cast-iron ring base + spring-mounted dummy
  addToBucket(steelBucket, new THREE.CylinderGeometry(0.42, 0.48, 0.12, 16), 4.9, 0.06, 0.65);

  const dummyPivot = new THREE.Group();
  dummyPivot.position.set(4.9, 0.12, 0.65);
  dummyPivot.add(createCombatDummy(propRes, pal));
  group.add(dummyPivot);

  // 10. Podložka pádu / vstávání (-2.2, 0, 4.5)
  const padBody = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.5, 0.06, 1.5)), padMat);
  padBody.position.set(-2.2, 0.03, 4.5);
  padBody.receiveShadow = true;
  group.add(padBody);
  addToBucket(amberBucket, new THREE.BoxGeometry(1.66, 0.032, 1.66), -2.2, 0.016, 4.5);
  addToBucket(cyanBucket, new THREE.BoxGeometry(1.12, 0.012, 0.03), -2.2, 0.062, 4.5 - 0.52);
  addToBucket(cyanBucket, new THREE.BoxGeometry(1.12, 0.012, 0.03), -2.2, 0.062, 4.5 + 0.52);

  // 11. All 8 floor proximity rings merged into ONE draw call
  const interactCoords: Array<[number, number]> = [
    [-2.8, 2.0],
    [0.0, -3.2],
    [2.8, 2.0],
    [6.5, -1.35],
    [0.0, -5.65],
    [-5.8, -0.7],
    [4.9, 0.65],
    [-2.2, 4.5],
  ];
  for (let i = 0; i < interactCoords.length; i++) {
    const [ix, iz] = interactCoords[i];
    addToBucket(promptRingBucket, new THREE.RingGeometry(0.76, 0.82, 24), ix, 0.016, iz, -Math.PI / 2, 0, 0);
  }
  const promptRingMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.44,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );

  // Flush static architectural buckets (6 draw calls total)
  flushBucket(concreteBucket, concreteMat, group, geometries, true, true);
  flushBucket(concreteLightBucket, concreteLightMat, group, geometries, true, true);
  flushBucket(steelBucket, steelMat, group, geometries, true, true);
  flushBucket(amberBucket, amberTrimMat, group, geometries, false, false);
  flushBucket(cyanBucket, cyanGlowMat, group, geometries, false, false);
  flushBucket(promptRingBucket, promptRingMat, group, geometries, false, false);

  // Overhead mocap sensor gantry arch — flush at back corners (±4.85, z=-8.75), height 3.55m
  const gantrySteelMat = trackMat(steelMat.clone());
  const gantryLightMat = trackMat(concreteLightMat.clone());
  const gantryAmberMat = trackMat(amberTrimMat.clone());
  const gantryCyanMat = trackMat(cyanGlowMat.clone());

  const gH = 3.55;
  const gX = 4.85;
  const gZ = p.zMin + 0.25;
  const pillarGeo = trackGeo(new THREE.BoxGeometry(0.42, gH, 0.42));
  const pillarBaseGeo = trackGeo(new THREE.BoxGeometry(0.62, 0.2, 0.62));

  const pillarL = new THREE.Mesh(pillarGeo, gantrySteelMat);
  pillarL.position.set(-gX, p.topY + gH / 2, gZ);
  pillarL.castShadow = true;
  group.add(pillarL);

  const pillarBaseL = new THREE.Mesh(pillarBaseGeo, gantryLightMat);
  pillarBaseL.position.set(-gX, p.topY + 0.1, gZ);
  group.add(pillarBaseL);

  const pillarR = new THREE.Mesh(pillarGeo, gantrySteelMat);
  pillarR.position.set(gX, p.topY + gH / 2, gZ);
  pillarR.castShadow = true;
  group.add(pillarR);

  const pillarBaseR = new THREE.Mesh(pillarBaseGeo, gantryLightMat);
  pillarBaseR.position.set(gX, p.topY + 0.1, gZ);
  group.add(pillarBaseR);

  const crossBeam = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(gX * 2 + 0.6, 0.46, 0.56)), gantryLightMat);
  crossBeam.position.set(0, p.topY + gH + 0.2, gZ);
  crossBeam.castShadow = true;
  group.add(crossBeam);

  const beamCap = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(gX * 2 + 0.8, 0.12, 0.66)), gantrySteelMat);
  beamCap.position.set(0, p.topY + gH + 0.48, gZ);
  group.add(beamCap);

  const beamAccent = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(7.6, 0.08, 0.6)), gantryAmberMat);
  beamAccent.position.set(0, p.topY + gH - 0.02, gZ);
  group.add(beamAccent);

  const podGeo = trackGeo(new THREE.BoxGeometry(0.36, 0.2, 0.3));
  const lensGeo = trackGeo(new THREE.CylinderGeometry(0.055, 0.055, 0.07, 10));
  lensGeo.rotateX(Math.PI / 2);
  for (const px of [-2.8, 0, 2.8]) {
    const pod = new THREE.Mesh(podGeo, gantrySteelMat);
    pod.position.set(px, p.topY + gH - 0.16, gZ + 0.16);
    group.add(pod);
    const lens = new THREE.Mesh(lensGeo, gantryCyanMat);
    lens.position.set(px, p.topY + gH - 0.16, gZ + 0.32);
    group.add(lens);
  }

  // Framed steel airlock doorway (COURSE.doorWall.width=2.4 => x=5.3..7.7, cleanly clears stairs xMax=5.2)
  const dw = COURSE.doorWall;
  const wallGroup = new THREE.Group();
  wallGroup.position.set(dw.x, 0, dw.z);

  const jambW = (dw.width - dw.openingHalfWidth * 2) / 2;
  const wallH = 2.6;
  const wallD = 0.32;
  const doorH = 2.15;

  const doorConcreteMat = trackMat(concreteMat.clone());
  const doorSteelMat = trackMat(steelMat.clone());
  const doorLightMat = trackMat(concreteLightMat.clone());
  const doorAmberMat = trackMat(amberTrimMat.clone());
  const doorCyanMat = trackMat(cyanGlowMat.clone());

  const jambGeo = trackGeo(new THREE.BoxGeometry(jambW, wallH, wallD));
  const jambL = new THREE.Mesh(jambGeo, doorConcreteMat);
  jambL.position.set(-(dw.openingHalfWidth + jambW / 2), wallH / 2, 0);
  jambL.castShadow = true;
  jambL.receiveShadow = true;
  wallGroup.add(jambL);

  const jambR = new THREE.Mesh(jambGeo, doorConcreteMat);
  jambR.position.set(dw.openingHalfWidth + jambW / 2, wallH / 2, 0);
  jambR.castShadow = true;
  jambR.receiveShadow = true;
  wallGroup.add(jambR);

  const headerH = wallH - doorH;
  const header = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(dw.openingHalfWidth * 2 + 0.02, headerH, wallD)),
    doorConcreteMat
  );
  header.position.set(0, doorH + headerH / 2, 0);
  header.castShadow = true;
  wallGroup.add(header);

  const frameTop = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(dw.openingHalfWidth * 2 + 0.16, 0.09, wallD + 0.06)),
    doorSteelMat
  );
  frameTop.position.set(0, doorH + 0.02, 0);
  wallGroup.add(frameTop);

  const statusBar = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.9, 0.055, wallD + 0.08)),
    doorCyanMat
  );
  statusBar.position.set(0, wallH - 0.16, 0);
  wallGroup.add(statusBar);

  const doorPivot = new THREE.Group();
  doorPivot.position.set(-dw.openingHalfWidth + 0.02, 0, 0);
  const doorW = dw.openingHalfWidth * 2 - 0.04;
  const doorLeaf = createAirlockDoorPanel(propRes, doorW, doorH);
  doorPivot.add(doorLeaf.group);
  wallGroup.add(doorPivot);
  group.add(wallGroup);

  const occluders: OccluderHandle[] = [
    {
      center: new THREE.Vector3(-gX, p.topY + gH * 0.5, gZ),
      radius: 1.65,
      materials: [gantrySteelMat, gantryLightMat, gantryAmberMat, gantryCyanMat],
      opacity: 1,
    },
    {
      center: new THREE.Vector3(gX, p.topY + gH * 0.5, gZ),
      radius: 1.65,
      materials: [gantrySteelMat, gantryLightMat, gantryAmberMat, gantryCyanMat],
      opacity: 1,
    },
    {
      center: new THREE.Vector3(dw.x, 1.35, dw.z),
      radius: 1.55,
      materials: [doorConcreteMat, doorSteelMat, doorLightMat, doorAmberMat, doorCyanMat, ...doorLeaf.materials],
      opacity: 1,
    },
  ];

  // --- SYNCHRONOUS ORIGINAL PROCEDURAL EXTERIOR PROPS (framing perimeter, zero overlap) ---
  const propsGroup = new THREE.Group();
  propsGroup.name = 'ProceduralExteriorProps';
  group.add(propsGroup);

  // 4 Corner Proving-Ground Light Towers (aimed inward toward arena center)
  const lampPlacements: Array<[number, number, number]> = [
    [-11.8, -11.8, Math.PI * 0.25],
    [11.8, -11.8, -Math.PI * 0.25],
    [-11.8, 11.8, Math.PI * 0.75],
    [11.8, 11.8, -Math.PI * 0.75],
  ];
  for (const [lx, lz, yaw] of lampPlacements) {
    const lamp = createStreetLamp(propRes, pal);
    lamp.position.set(lx, 0, lz);
    lamp.rotation.y = yaw;
    propsGroup.add(lamp);
  }

  // Industrial Pressurized Storage Tanks outside west & north perimeter
  const tankSpots: Array<[number, number, number, number]> = [
    [-14.2, -5.5, 2.25, 0.4],
    [-14.2, -2.5, 1.9, 1.2],
    [8.5, -14.0, 2.45, 0],
  ];
  for (const [tx, tz, h, yaw] of tankSpots) {
    const tank = createStorageTank(propRes, pal, h);
    tank.position.set(tx, 0, tz);
    tank.rotation.y = yaw;
    propsGroup.add(tank);
  }

  // HVAC Dual-Fan Condenser Units outside east & north perimeter
  const hvacSpots: Array<[number, number, number]> = [
    [13.8, -4.5, -Math.PI / 2],
    [13.8, -1.8, -Math.PI / 2],
    [-9.2, -13.6, 0],
  ];
  for (const [ax, az, yaw] of hvacSpots) {
    const hvac = createHvacUnit(propRes, pal);
    hvac.position.set(ax, 0, az);
    hvac.rotation.y = yaw;
    propsGroup.add(hvac);
  }

  // Calibration Chamber Pod landmark beside north platform
  const pod = createCalibrationPod(propRes, pal);
  pod.position.set(-8.6, 0, -10.0);
  pod.rotation.y = 0.25;
  propsGroup.add(pod);

  // --- ENCLOSED TEST CONTROL BUILDING (automatic sliding double doors + FPW interior) ---
  const b = COURSE.building;
  const bW = b.xMax - b.xMin; // 5.6m (X)
  const bD = b.zMax - b.zMin; // 5.0m (Z)
  const bH = b.height; // 3.4m
  const bT = b.wallThickness; // 0.24m
  const bCX = (b.xMin + b.xMax) * 0.5;
  const bCZ = (b.zMin + b.zMax) * 0.5;

  const buildingGroup = new THREE.Group();
  buildingGroup.name = 'ControlBuilding';
  group.add(buildingGroup);

  // Dedicated cloned materials for building shell so isometric occlusion fade never affects other props
  const bWallMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x3b485b, roughness: 0.78, metalness: 0.16 })
  );
  const bWallInnerMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x4b5b70, roughness: 0.72, metalness: 0.12 })
  );
  const bSteelMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.34, metalness: 0.82 })
  );
  const bRoofMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x2c3747, roughness: 0.8, metalness: 0.22 })
  );
  const bAmberMat = trackMat(amberTrimMat.clone());
  const bGlassMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x7dd3fc,
      roughness: 0.14,
      metalness: 0.25,
      transparent: true,
      opacity: 0.26,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );
  const bFloorMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x293444, roughness: 0.58, metalness: 0.22 })
  );
  const bCeilingLedMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      emissive: 0xe0f2fe,
      emissiveIntensity: 1.5,
      roughness: 0.2,
      metalness: 0.05,
    })
  );
  const bMonitorScreenMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x0ea5e9,
      emissive: 0x0284c7,
      emissiveIntensity: 1.15,
      roughness: 0.22,
      metalness: 0.1,
    })
  );
  const bMonitorAmberMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfbbf24,
      emissive: 0xd97706,
      emissiveIntensity: 0.85,
      roughness: 0.25,
      metalness: 0.1,
    })
  );
  const buildingDoorStatusMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xd97706,
      emissiveIntensity: 1.1,
      roughness: 0.24,
      metalness: 0.12,
    })
  );

  // Raised interior floor pad (flush and crisp inside walls)
  const bFloor = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(bW - 0.04, 0.03, bD - 0.04)),
    bFloorMat
  );
  bFloor.position.set(bCX, 0.015, bCZ);
  bFloor.receiveShadow = true;
  buildingGroup.add(bFloor);

  // Exterior welcome guide pad leading straight into East double sliding doors
  const entryPad = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(1.5, 0.025, b.doorOpeningHalfWidth * 2 + 0.5)),
    concreteLightMat
  );
  entryPad.position.set(b.xMax + 0.78, 0.012, b.doorZCenter);
  entryPad.receiveShadow = true;
  buildingGroup.add(entryPad);

  const entryStripeGeo = trackGeo(new THREE.BoxGeometry(0.16, 0.032, b.doorOpeningHalfWidth * 2 - 0.2));
  const entryStripe = new THREE.Mesh(entryStripeGeo, amberTrimMat);
  entryStripe.position.set(b.xMax + 0.36, 0.016, b.doorZCenter);
  buildingGroup.add(entryStripe);
  const entryGlow = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.06, 0.034, b.doorOpeningHalfWidth * 2 - 0.1)),
    cyanGlowMat
  );
  entryGlow.position.set(b.xMax, 0.017, b.doorZCenter);
  buildingGroup.add(entryGlow);

  const addBuildingBox = (
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    mat: THREE.Material,
    cast = true,
    receive = true
  ) => {
    const m = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, h, d)), mat);
    m.position.set(x, y, z);
    m.castShadow = cast;
    m.receiveShadow = receive;
    buildingGroup.add(m);
    return m;
  };

  // West solid wall (x = b.xMin) — interior backsplash wall behind control console
  addBuildingBox(bT, bH, bD, b.xMin, bH * 0.5, bCZ, bWallMat);
  // Subtle interior paneling band along West wall
  addBuildingBox(0.04, 1.15, bD - 0.5, b.xMin + bT * 0.5 + 0.02, 1.75, bCZ, bWallInnerMat, false, true);
  // Baseboard trim West
  addBuildingBox(0.06, 0.16, bD - bT, b.xMin + bT * 0.5 + 0.03, 0.08, bCZ, bSteelMat, false, true);

  // North wall (z = b.zMin) with wide horizontal clerestory window
  addBuildingBox(bW, 1.1, bT, bCX, 0.55, b.zMin, bWallMat); // bottom sill wall
  addBuildingBox(bW, 0.95, bT, bCX, bH - 0.475, b.zMin, bWallMat); // top header wall
  addBuildingBox(1.15, bH - 2.05, bT, b.xMin + 0.575, 1.1 + (bH - 2.05) * 0.5, b.zMin, bWallMat);
  addBuildingBox(1.15, bH - 2.05, bT, b.xMax - 0.575, 1.1 + (bH - 2.05) * 0.5, b.zMin, bWallMat);
  addBuildingBox(bW - 2.3, bH - 2.05, 0.04, bCX, 1.1 + (bH - 2.05) * 0.5, b.zMin, bGlassMat, false, false);
  addBuildingBox(bW - 2.25, 0.08, bT + 0.04, bCX, 1.12, b.zMin, bSteelMat, false, true); // sill
  addBuildingBox(bW - 2.25, 0.08, bT + 0.04, bCX, bH - 0.95, b.zMin, bSteelMat, false, true); // lintel
  addBuildingBox(0.08, bH - 2.05, bT + 0.02, bCX, 1.1 + (bH - 2.05) * 0.5, b.zMin, bSteelMat, false, true); // mullion

  // South wall (z = b.zMax) with wide panoramic observation window (faces 45° SE camera!)
  addBuildingBox(bW, 0.95, bT, bCX, 0.475, b.zMax, bWallMat); // bottom wall
  addBuildingBox(bW, 0.75, bT, bCX, bH - 0.375, b.zMax, bWallMat); // top header
  addBuildingBox(0.9, bH - 1.7, bT, b.xMin + 0.45, 0.95 + (bH - 1.7) * 0.5, b.zMax, bWallMat);
  addBuildingBox(0.9, bH - 1.7, bT, b.xMax - 0.45, 0.95 + (bH - 1.7) * 0.5, b.zMax, bWallMat);
  addBuildingBox(bW - 1.8, bH - 1.7, 0.04, bCX, 0.95 + (bH - 1.7) * 0.5, b.zMax, bGlassMat, false, false);
  addBuildingBox(bW - 1.75, 0.09, bT + 0.05, bCX, 0.97, b.zMax, bSteelMat, false, true);
  addBuildingBox(bW - 1.75, 0.09, bT + 0.05, bCX, bH - 0.75, b.zMax, bSteelMat, false, true);
  addBuildingBox(0.08, bH - 1.7, bT + 0.02, bCX - 1.25, 0.95 + (bH - 1.7) * 0.5, b.zMax, bSteelMat, false, true);
  addBuildingBox(0.08, bH - 1.7, bT + 0.02, bCX + 1.25, 0.95 + (bH - 1.7) * 0.5, b.zMax, bSteelMat, false, true);

  // East wall (x = b.xMax) with central sliding double doorway + flanking vertical side lights
  const doorHalf = b.doorOpeningHalfWidth;
  const sideLen = (bD - doorHalf * 2) * 0.5; // 1.55m each side
  const northJambZ = b.zMin + sideLen * 0.5;
  const southJambZ = b.zMax - sideLen * 0.5;

  // Lower solid jamb sections & outer pillars
  addBuildingBox(bT, bH, sideLen, b.xMax, bH * 0.5, northJambZ, bWallMat);
  addBuildingBox(bT, bH, sideLen, b.xMax, bH * 0.5, southJambZ, bWallMat);
  // Header above doorway
  const doorHeaderH = bH - b.doorHeight;
  addBuildingBox(bT, doorHeaderH, doorHalf * 2 + 0.04, b.xMax, b.doorHeight + doorHeaderH * 0.5, b.doorZCenter, bWallMat);

  // Corner steel pilasters wrapping all 4 corners for crisp silhouette
  const cornerCoords: Array<[number, number]> = [
    [b.xMin, b.zMin],
    [b.xMin, b.zMax],
    [b.xMax, b.zMin],
    [b.xMax, b.zMax],
  ];
  for (const [cx, cz] of cornerCoords) {
    addBuildingBox(0.36, bH + 0.14, 0.36, cx, (bH + 0.14) * 0.5, cz, bSteelMat, true, true);
  }

  // Steel doorway frame & overhead glowing sensor sign
  addBuildingBox(bT + 0.12, b.doorHeight + 0.08, 0.12, b.xMax, (b.doorHeight + 0.08) * 0.5, b.doorZCenter - doorHalf, bSteelMat);
  addBuildingBox(bT + 0.12, b.doorHeight + 0.08, 0.12, b.xMax, (b.doorHeight + 0.08) * 0.5, b.doorZCenter + doorHalf, bSteelMat);
  addBuildingBox(bT + 0.16, 0.16, doorHalf * 2 + 0.24, b.xMax, b.doorHeight + 0.08, b.doorZCenter, bSteelMat);
  // Exterior amber hazard overhang canopy above entrance
  addBuildingBox(0.62, 0.09, doorHalf * 2 + 0.9, b.xMax + 0.36, b.doorHeight + 0.32, b.doorZCenter, bSteelMat);
  addBuildingBox(0.08, 0.055, doorHalf * 2 + 0.72, b.xMax + 0.68, b.doorHeight + 0.32, b.doorZCenter, bAmberMat, false, false);
  // Status light bar (amber when closed, emerald/cyan when open)
  addBuildingBox(0.09, 0.085, 1.15, b.xMax + 0.17, b.doorHeight + 0.56, b.doorZCenter, buildingDoorStatusMat, false, false);
  addBuildingBox(0.09, 0.085, 1.15, b.xMax - 0.17, b.doorHeight + 0.56, b.doorZCenter, buildingDoorStatusMat, false, false);

  // Articulated double sliding door leaves (slide outward along -Z and +Z)
  const leafW = doorHalf - 0.02;
  const leafH = b.doorHeight - 0.04;
  const makeSlidingLeaf = (side: -1 | 1): THREE.Group => {
    const leaf = new THREE.Group();
    leaf.position.set(b.xMax - 0.18, leafH * 0.5 + 0.02, b.doorZCenter + side * (leafW * 0.5));
    const frameMat = bSteelMat;
    // Outer frame stiles & rails around central glass pane
    const railH = 0.22;
    const stileW = 0.16;
    const topRail = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.09, railH, leafW)), frameMat);
    topRail.position.y = leafH * 0.5 - railH * 0.5;
    leaf.add(topRail);
    const botKick = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.09, 0.62, leafW)), bWallMat);
    botKick.position.y = -leafH * 0.5 + 0.31;
    leaf.add(botKick);
    const innerStile = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.095, leafH, stileW)), frameMat);
    innerStile.position.z = -side * (leafW * 0.5 - stileW * 0.5);
    leaf.add(innerStile);
    const outerStile = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.095, leafH, stileW)), frameMat);
    outerStile.position.z = side * (leafW * 0.5 - stileW * 0.5);
    leaf.add(outerStile);
    // Frosted industrial glass window inside each door leaf
    const glassH = leafH - railH - 0.62;
    const glassW = leafW - stileW * 2;
    const pane = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.03, glassH, glassW)), bGlassMat);
    pane.position.y = -leafH * 0.5 + 0.62 + glassH * 0.5;
    leaf.add(pane);
    // Vertical glowing handle strip on meeting edge
    const strip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.115, 0.55, 0.035)), bAmberMat);
    strip.position.set(0, 0.08, -side * (leafW * 0.5 - 0.09));
    leaf.add(strip);
    buildingGroup.add(leaf);
    return leaf;
  };
  const buildingDoorL = makeSlidingLeaf(-1);
  const buildingDoorR = makeSlidingLeaf(1);

  // Roof slab with steel parapet rim + HVAC rooftop vent detail
  addBuildingBox(bW + 0.36, 0.22, bD + 0.36, bCX, bH + 0.11, bCZ, bRoofMat, true, true);
  // Parapet lip
  addBuildingBox(bW + 0.44, 0.26, 0.16, bCX, bH + 0.28, b.zMin - 0.16, bSteelMat);
  addBuildingBox(bW + 0.44, 0.26, 0.16, bCX, bH + 0.28, b.zMax + 0.16, bSteelMat);
  addBuildingBox(0.16, 0.26, bD + 0.44, b.xMin - 0.16, bH + 0.28, bCZ, bSteelMat);
  addBuildingBox(0.16, 0.26, bD + 0.44, b.xMax + 0.16, bH + 0.28, bCZ, bSteelMat);
  // Amber accent fascia stripe running along east/south roofline
  addBuildingBox(0.06, 0.08, bD + 0.2, b.xMax + 0.2, bH + 0.14, bCZ, bAmberMat, false, false);
  addBuildingBox(bW + 0.2, 0.08, 0.06, bCX, bH + 0.14, b.zMax + 0.2, bAmberMat, false, false);
  // Rooftop mechanical vent box
  addBuildingBox(1.25, 0.52, 0.95, bCX - 1.2, bH + 0.46, bCZ - 0.85, bSteelMat);
  addBuildingBox(0.9, 0.06, 0.72, bCX - 1.2, bH + 0.74, bCZ - 0.85, bWallInnerMat, false, true);

  // Ceiling LED strip fixtures (visible overhead in FPW!)
  for (const lz of [bCZ - 1.1, bCZ + 1.1]) {
    addBuildingBox(2.6, 0.06, 0.24, bCX + 0.1, bH - 0.03, lz, bSteelMat, false, false);
    addBuildingBox(2.45, 0.035, 0.14, bCX + 0.1, bH - 0.065, lz, bCeilingLedMat, false, false);
  }

  // Interior Prop 1: Control console desk along West wall (matches COURSE.building.interiorObstacles[0])
  addBuildingBox(0.88, 0.07, 3.0, -9.2, 0.82, 7.1, bSteelMat); // desktop
  addBuildingBox(0.76, 0.8, 0.12, -9.2, 0.4, 5.72, bWallMat); // left leg
  addBuildingBox(0.76, 0.8, 0.12, -9.2, 0.4, 8.48, bWallMat); // right leg
  addBuildingBox(0.14, 0.76, 2.7, -9.55, 0.42, 7.1, bWallMat); // modesty panel
  // Dual curved-feel industrial monitors + amber status screen
  for (const [mz, mat] of [
    [6.35, bMonitorScreenMat],
    [7.1, bMonitorScreenMat],
    [7.85, bMonitorAmberMat],
  ] as Array<[number, THREE.Material]>) {
    addBuildingBox(0.06, 0.42, 0.62, -9.42, 1.26, mz, bSteelMat, false, true);
    addBuildingBox(0.02, 0.34, 0.54, -9.38, 1.26, mz, mat, false, false);
    addBuildingBox(0.08, 0.18, 0.08, -9.46, 0.96, mz, bSteelMat, false, true);
  }
  // Keyboard tray
  addBuildingBox(0.24, 0.03, 0.65, -8.98, 0.87, 7.1, bWallInnerMat, false, true);

  // Interior Prop 2: Steel storage rack with crates along North wall (matches COURSE.building.interiorObstacles[1])
  for (const rx of [-8.0, -6.85, -5.7]) {
    addBuildingBox(0.07, 1.95, 0.07, rx, 0.975, 4.92, bSteelMat);
    addBuildingBox(0.07, 1.95, 0.07, rx, 0.975, 5.48, bSteelMat);
  }
  for (const ry of [0.12, 0.78, 1.44, 1.92]) {
    addBuildingBox(2.42, 0.05, 0.62, -6.85, ry, 5.2, bSteelMat);
  }
  // Small cargo boxes seated neatly on rack shelves
  const cratePositions: Array<[number, number, number]> = [
    [-7.4, 0.4, 5.2],
    [-6.3, 0.4, 5.2],
    [-7.45, 1.06, 5.2],
    [-6.2, 1.06, 5.2],
    [-6.85, 1.72, 5.2],
  ];
  for (const [cx, cy, cz] of cratePositions) {
    addBuildingBox(0.56, 0.46, 0.44, cx, cy, cz, cy > 1.2 ? bAmberMat : bWallInnerMat);
  }

  // Interior wall-mounted glowing orientation screen on South-West corner
  addBuildingBox(0.04, 0.75, 1.15, b.xMin + 0.16, 2.05, b.zMax - 1.1, bSteelMat, false, true);
  addBuildingBox(0.02, 0.63, 1.02, b.xMin + 0.185, 2.05, b.zMax - 1.1, bMonitorScreenMat, false, false);

  // Subtle floor safety outline inside doorway
  addBuildingBox(0.08, 0.036, doorHalf * 2 - 0.1, b.xMax - 0.45, 0.018, b.doorZCenter, bAmberMat, false, false);

  // 2 soft interior point lights (warm overhead fill + cool console accent, no shadows for high FPS)
  const interiorLightMain = new THREE.PointLight(0xeef6ff, 7.5, 11.5, 2);
  interiorLightMain.position.set(bCX + 0.35, bH - 0.38, bCZ);
  buildingGroup.add(interiorLightMain);

  const interiorLightConsole = new THREE.PointLight(0x38bdf8, 3.8, 7.0, 2);
  interiorLightConsole.position.set(-8.65, 1.55, 7.1);
  buildingGroup.add(interiorLightConsole);

  // Fade building roof/front shell only when blocking the player from outside in isometric mode
  occluders.push({
    center: new THREE.Vector3(bCX, bH * 0.55, bCZ),
    radius: 3.1,
    materials: [bWallMat, bRoofMat, bSteelMat, bAmberMat],
    opacity: 1,
  });

  return {
    group,
    doorPivot,
    leverPivot,
    dummyPivot,
    buttonCap,
    buttonMat,
    leverTipMat,
    pickupCrate,
    pickupHomePos,
    buildingDoorL,
    buildingDoorR,
    buildingDoorStatusMat,
    buildingInteriorLights: [interiorLightMain, interiorLightConsole],
    occluders,
    disposables: { geometries, materials, textures },
  };
}
