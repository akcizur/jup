import * as THREE from 'three';
import type { LivingWorldState } from '../core/livingWorld';

interface NpcVisual {
  root: THREE.Group;
  leftLeg: THREE.Object3D;
  rightLeg: THREE.Object3D;
  leftArm: THREE.Object3D;
  rightArm: THREE.Object3D;
  handAnchor: THREE.Object3D;
}

interface DogVisual {
  root: THREE.Group;
  legs: THREE.Object3D[];
  tail: THREE.Object3D;
  leashLine: THREE.Line;
  leashPosAttr: THREE.BufferAttribute;
}

interface CarVisual {
  root: THREE.Group;
  wheels: THREE.Object3D[];
  brakeLightMat: THREE.MeshStandardMaterial;
}

interface CatVisual {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  legs: THREE.Object3D[];
  tail: THREE.Object3D;
}

interface PigeonVisual {
  root: THREE.Group;
  headPivot: THREE.Group;
  wingL: THREE.Group;
  wingR: THREE.Group;
}

export interface LivingWorldVisuals {
  root: THREE.Group;
  sync: (world: LivingWorldState) => void;
  dispose: () => void;
}

const _tmpHandWorld = new THREE.Vector3();

/**
 * Creates all composite low-poly 3D meshes for the living sídliště:
 * - 10 articulated NPCs
 * - 2 leashed dogs
 * - 4 Eastern-Bloc style cars with glowing headlights/brake lights & spinning wheels
 * - 3 animated cats
 * - 12 pigeons with flapping wings & bobbing pecking heads
 */
export function createLivingWorldVisuals(initial: LivingWorldState): LivingWorldVisuals {
  const root = new THREE.Group();
  root.name = 'LivingWorld';

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  const tGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const tMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  // Shared materials
  const skinMat = tMat(new THREE.MeshStandardMaterial({ color: 0xdfb89c, roughness: 0.78, flatShading: true }));
  const tireMat = tMat(new THREE.MeshStandardMaterial({ color: 0x1a1e24, roughness: 0.92, flatShading: true }));
  const rimMat = tMat(new THREE.MeshStandardMaterial({ color: 0xb5bcc4, roughness: 0.4, metalness: 0.7, flatShading: true }));
  const glassMat = tMat(new THREE.MeshStandardMaterial({ color: 0x26384a, roughness: 0.2, metalness: 0.65, flatShading: true }));
  const headlightMat = tMat(
    new THREE.MeshStandardMaterial({
      color: 0xfff5d4,
      emissive: 0xffd27a,
      emissiveIntensity: 1.5,
      roughness: 0.2,
    })
  );
  const bumperMat = tMat(new THREE.MeshStandardMaterial({ color: 0x2c323b, roughness: 0.55, metalness: 0.5, flatShading: true }));
  const leashMat = tMat(new THREE.LineBasicMaterial({ color: 0x2b241d }));
  const beakMat = tMat(new THREE.MeshStandardMaterial({ color: 0xd99b38, roughness: 0.6, flatShading: true }));
  const wingTipMat = tMat(new THREE.MeshStandardMaterial({ color: 0x454d59, roughness: 0.85, flatShading: true }));

  // --- 1. Build 10 articulated low-poly NPCs ---
  const npcVisuals: NpcVisual[] = [];
  const torsoGeo = tGeo(new THREE.BoxGeometry(0.42, 0.56, 0.24));
  const headGeo = tGeo(new THREE.BoxGeometry(0.24, 0.26, 0.24));
  const hairGeo = tGeo(new THREE.BoxGeometry(0.26, 0.1, 0.26));
  const hatGeo = tGeo(new THREE.BoxGeometry(0.28, 0.1, 0.28));
  const legGeo = tGeo(new THREE.BoxGeometry(0.14, 0.58, 0.15));
  const armGeo = tGeo(new THREE.BoxGeometry(0.12, 0.48, 0.12));

  for (const npc of initial.npcs) {
    const g = new THREE.Group();
    const coatMat = tMat(new THREE.MeshStandardMaterial({ color: npc.coatColor, roughness: 0.82, flatShading: true }));
    const pantsMat = tMat(new THREE.MeshStandardMaterial({ color: npc.pantsColor, roughness: 0.86, flatShading: true }));
    const hairMat = tMat(new THREE.MeshStandardMaterial({ color: npc.hairColor, roughness: 0.9, flatShading: true }));

    // Legs pivoted at hip (y = 0.62)
    const leftLeg = new THREE.Group();
    leftLeg.position.set(-0.1, 0.62, 0);
    const lLegMesh = new THREE.Mesh(legGeo, pantsMat);
    lLegMesh.position.y = -0.31;
    lLegMesh.castShadow = true;
    leftLeg.add(lLegMesh);
    g.add(leftLeg);

    const rightLeg = new THREE.Group();
    rightLeg.position.set(0.1, 0.62, 0);
    const rLegMesh = new THREE.Mesh(legGeo, pantsMat);
    rLegMesh.position.y = -0.31;
    rLegMesh.castShadow = true;
    rightLeg.add(rLegMesh);
    g.add(rightLeg);

    // Torso
    const torso = new THREE.Mesh(torsoGeo, coatMat);
    torso.position.y = 0.92;
    torso.castShadow = true;
    g.add(torso);

    // Arms pivoted at shoulder (y = 1.15)
    const leftArm = new THREE.Group();
    leftArm.position.set(-0.27, 1.15, 0);
    const lArmMesh = new THREE.Mesh(armGeo, coatMat);
    lArmMesh.position.y = -0.22;
    lArmMesh.castShadow = true;
    leftArm.add(lArmMesh);
    g.add(leftArm);

    const rightArm = new THREE.Group();
    rightArm.position.set(0.27, 1.15, 0);
    const rArmMesh = new THREE.Mesh(armGeo, coatMat);
    rArmMesh.position.y = -0.22;
    rArmMesh.castShadow = true;
    rightArm.add(rArmMesh);
    const handAnchor = new THREE.Object3D();
    handAnchor.position.set(0, -0.44, 0.04);
    rightArm.add(handAnchor);
    g.add(rightArm);

    // Head + hair / optional hat
    const head = new THREE.Mesh(headGeo, skinMat);
    head.position.y = 1.35;
    head.castShadow = true;
    g.add(head);

    if (npc.hatColor !== null) {
      const hatMat = tMat(new THREE.MeshStandardMaterial({ color: npc.hatColor, roughness: 0.85, flatShading: true }));
      const hat = new THREE.Mesh(hatGeo, hatMat);
      hat.position.y = 1.49;
      g.add(hat);
    } else {
      const hair = new THREE.Mesh(hairGeo, hairMat);
      hair.position.set(0, 1.48, -0.01);
      g.add(hair);
    }

    root.add(g);
    npcVisuals.push({ root: g, leftLeg, rightLeg, leftArm, rightArm, handAnchor });
  }

  // --- 2. Build 2 low-poly dogs + visible leashes ---
  const dogVisuals: DogVisual[] = [];
  const dogBodyGeo = tGeo(new THREE.BoxGeometry(0.28, 0.24, 0.56));
  const dogHeadGeo = tGeo(new THREE.BoxGeometry(0.22, 0.2, 0.24));
  const dogSnoutGeo = tGeo(new THREE.BoxGeometry(0.12, 0.1, 0.14));
  const dogEarGeo = tGeo(new THREE.BoxGeometry(0.06, 0.14, 0.08));
  const dogLegGeo = tGeo(new THREE.BoxGeometry(0.075, 0.26, 0.075));
  const dogTailGeo = tGeo(new THREE.BoxGeometry(0.06, 0.06, 0.24));

  for (const dog of initial.dogs) {
    const g = new THREE.Group();
    const bodyMat = tMat(new THREE.MeshStandardMaterial({ color: dog.bodyColor, roughness: 0.88, flatShading: true }));
    const accentMat = tMat(new THREE.MeshStandardMaterial({ color: dog.accentColor, roughness: 0.88, flatShading: true }));

    const body = new THREE.Mesh(dogBodyGeo, bodyMat);
    body.position.y = 0.36;
    body.castShadow = true;
    g.add(body);

    const head = new THREE.Mesh(dogHeadGeo, bodyMat);
    head.position.set(0, 0.5, 0.28);
    head.castShadow = true;
    g.add(head);

    const snout = new THREE.Mesh(dogSnoutGeo, accentMat);
    snout.position.set(0, 0.46, 0.44);
    g.add(snout);

    for (const sx of [-0.11, 0.11]) {
      const ear = new THREE.Mesh(dogEarGeo, accentMat);
      ear.position.set(sx, 0.56, 0.25);
      g.add(ear);
    }

    const tail = new THREE.Group();
    tail.position.set(0, 0.44, -0.27);
    const tailMesh = new THREE.Mesh(dogTailGeo, accentMat);
    tailMesh.position.set(0, 0.05, -0.1);
    tailMesh.rotation.x = 0.5;
    tail.add(tailMesh);
    g.add(tail);

    const legs: THREE.Object3D[] = [];
    const legOffsets: Array<[number, number]> = [
      [-0.09, 0.18],
      [0.09, 0.18],
      [-0.09, -0.18],
      [0.09, -0.18],
    ];
    for (const [lx, lz] of legOffsets) {
      const legP = new THREE.Group();
      legP.position.set(lx, 0.26, lz);
      const lm = new THREE.Mesh(dogLegGeo, bodyMat);
      lm.position.y = -0.13;
      lm.castShadow = true;
      legP.add(lm);
      g.add(legP);
      legs.push(legP);
    }

    // Leash connecting owner's hand to dog collar
    const leashPts = new Float32Array(6);
    const leashGeo = tGeo(new THREE.BufferGeometry());
    const leashPosAttr = new THREE.BufferAttribute(leashPts, 3);
    leashGeo.setAttribute('position', leashPosAttr);
    const leashLine = new THREE.Line(leashGeo, leashMat);
    leashLine.frustumCulled = false;
    root.add(leashLine);

    root.add(g);
    dogVisuals.push({ root: g, legs, tail, leashLine, leashPosAttr });
  }

  // --- 3. Build 4 low-poly vintage Czech cars ---
  const carVisuals: CarVisual[] = [];
  const wheelGeo = tGeo(new THREE.CylinderGeometry(0.32, 0.32, 0.2, 8));
  wheelGeo.rotateX(Math.PI / 2);
  const rimGeo = tGeo(new THREE.CylinderGeometry(0.16, 0.16, 0.22, 6));
  rimGeo.rotateX(Math.PI / 2);

  for (const car of initial.cars) {
    const g = new THREE.Group();
    const paintMat = tMat(
      new THREE.MeshStandardMaterial({
        color: car.bodyColor,
        roughness: 0.42,
        metalness: 0.25,
        flatShading: true,
      })
    );
    const brakeLightMat = tMat(
      new THREE.MeshStandardMaterial({
        color: 0xff3b30,
        emissive: 0xcc1812,
        emissiveIntensity: 0.7,
        roughness: 0.25,
      })
    );

    const len = car.length;
    const isWagon = car.id === 3;

    // Lower body chassis
    const body = new THREE.Mesh(tGeo(new THREE.BoxGeometry(len, 0.62, 1.66)), paintMat);
    body.position.y = 0.6;
    body.castShadow = true;
    body.receiveShadow = true;
    g.add(body);

    // Cabin greenhouse
    const cabLen = isWagon ? len * 0.62 : len * 0.48;
    const cabX = isWagon ? -0.35 : -0.18;
    const cabin = new THREE.Mesh(tGeo(new THREE.BoxGeometry(cabLen, 0.52, 1.48)), paintMat);
    cabin.position.set(cabX, 1.15, 0);
    cabin.castShadow = true;
    g.add(cabin);

    // Tinted glass wrap band slightly proud of cabin
    const winBand = new THREE.Mesh(tGeo(new THREE.BoxGeometry(cabLen + 0.04, 0.36, 1.52)), glassMat);
    winBand.position.set(cabX, 1.14, 0);
    g.add(winBand);

    // Bumpers front/rear
    const frontBumper = new THREE.Mesh(tGeo(new THREE.BoxGeometry(0.14, 0.18, 1.72)), bumperMat);
    frontBumper.position.set(len * 0.5 + 0.04, 0.4, 0);
    g.add(frontBumper);
    const rearBumper = new THREE.Mesh(tGeo(new THREE.BoxGeometry(0.14, 0.18, 1.72)), bumperMat);
    rearBumper.position.set(-len * 0.5 - 0.04, 0.4, 0);
    g.add(rearBumper);

    // Headlights (+X front) and taillights/brakelights (-X rear)
    for (const lz of [-0.56, 0.56]) {
      const hl = new THREE.Mesh(tGeo(new THREE.BoxGeometry(0.08, 0.16, 0.28)), headlightMat);
      hl.position.set(len * 0.5 + 0.02, 0.65, lz);
      g.add(hl);

      const tl = new THREE.Mesh(tGeo(new THREE.BoxGeometry(0.08, 0.15, 0.3)), brakeLightMat);
      tl.position.set(-len * 0.5 - 0.02, 0.66, lz);
      g.add(tl);
    }

    // 4 wheels
    const wheels: THREE.Object3D[] = [];
    const wx = len * 0.32;
    for (const [x, z] of [
      [wx, 0.82],
      [wx, -0.82],
      [-wx, 0.82],
      [-wx, -0.82],
    ]) {
      const wg = new THREE.Group();
      wg.position.set(x, 0.32, z);
      const tire = new THREE.Mesh(wheelGeo, tireMat);
      tire.castShadow = true;
      wg.add(tire);
      const rim = new THREE.Mesh(rimGeo, rimMat);
      wg.add(rim);
      g.add(wg);
      wheels.push(wg);
    }

    // Orient westbound cars (-1) around Y
    g.rotation.y = car.dir === 1 ? 0 : Math.PI;
    root.add(g);
    carVisuals.push({ root: g, wheels, brakeLightMat });
  }

  // --- 4. Build 3 low-poly cats ---
  const catVisuals: CatVisual[] = [];
  const catBodyGeo = tGeo(new THREE.BoxGeometry(0.18, 0.16, 0.36));
  const catHeadGeo = tGeo(new THREE.BoxGeometry(0.16, 0.15, 0.16));
  const catEarGeo = tGeo(new THREE.ConeGeometry(0.038, 0.07, 4));
  const catLegGeo = tGeo(new THREE.BoxGeometry(0.05, 0.14, 0.05));
  const catTailGeo = tGeo(new THREE.BoxGeometry(0.04, 0.04, 0.24));

  for (const cat of initial.cats) {
    const g = new THREE.Group();
    const coatMat = tMat(new THREE.MeshStandardMaterial({ color: cat.coatColor, roughness: 0.88, flatShading: true }));
    const accentMat = tMat(new THREE.MeshStandardMaterial({ color: cat.accentColor, roughness: 0.88, flatShading: true }));

    const bodyGroup = new THREE.Group();
    const body = new THREE.Mesh(catBodyGeo, coatMat);
    body.position.y = 0.2;
    body.castShadow = true;
    bodyGroup.add(body);

    const head = new THREE.Mesh(catHeadGeo, coatMat);
    head.position.set(0, 0.3, 0.2);
    head.castShadow = true;
    bodyGroup.add(head);

    for (const sx of [-0.055, 0.055]) {
      const ear = new THREE.Mesh(catEarGeo, accentMat);
      ear.position.set(sx, 0.4, 0.2);
      bodyGroup.add(ear);
    }

    const tail = new THREE.Group();
    tail.position.set(0, 0.25, -0.18);
    const tailMesh = new THREE.Mesh(catTailGeo, accentMat);
    tailMesh.position.set(0, 0.06, -0.11);
    tailMesh.rotation.x = 0.55;
    tail.add(tailMesh);
    bodyGroup.add(tail);

    const legs: THREE.Object3D[] = [];
    for (const [lx, lz] of [
      [-0.06, 0.12],
      [0.06, 0.12],
      [-0.06, -0.12],
      [0.06, -0.12],
    ]) {
      const lp = new THREE.Group();
      lp.position.set(lx, 0.14, lz);
      const lm = new THREE.Mesh(catLegGeo, accentMat);
      lm.position.y = -0.07;
      lp.add(lm);
      bodyGroup.add(lp);
      legs.push(lp);
    }

    g.add(bodyGroup);
    root.add(g);
    catVisuals.push({ root: g, bodyGroup, legs, tail });
  }

  // --- 5. Build 12 low-poly pigeons ---
  const pigeonVisuals: PigeonVisual[] = [];
  const pBodyGeo = tGeo(new THREE.BoxGeometry(0.14, 0.11, 0.22));
  const pHeadGeo = tGeo(new THREE.BoxGeometry(0.08, 0.09, 0.09));
  const pBeakGeo = tGeo(new THREE.BoxGeometry(0.03, 0.025, 0.06));
  const pWingGeo = tGeo(new THREE.BoxGeometry(0.2, 0.022, 0.12));

  for (const p of initial.pigeons) {
    const g = new THREE.Group();
    const pMat = tMat(new THREE.MeshStandardMaterial({ color: p.tint, roughness: 0.85, flatShading: true }));

    const body = new THREE.Mesh(pBodyGeo, pMat);
    body.position.y = 0.1;
    body.castShadow = true;
    g.add(body);

    const headPivot = new THREE.Group();
    headPivot.position.set(0, 0.14, 0.1);
    const head = new THREE.Mesh(pHeadGeo, wingTipMat);
    head.position.set(0, 0.03, 0.02);
    headPivot.add(head);
    const beak = new THREE.Mesh(pBeakGeo, beakMat);
    beak.position.set(0, 0.025, 0.085);
    headPivot.add(beak);
    g.add(headPivot);

    const wingL = new THREE.Group();
    wingL.position.set(-0.07, 0.13, 0);
    const wlm = new THREE.Mesh(pWingGeo, wingTipMat);
    wlm.position.set(-0.09, 0, 0);
    wingL.add(wlm);
    g.add(wingL);

    const wingR = new THREE.Group();
    wingR.position.set(0.07, 0.13, 0);
    const wrm = new THREE.Mesh(pWingGeo, wingTipMat);
    wrm.position.set(0.09, 0, 0);
    wingR.add(wrm);
    g.add(wingR);

    root.add(g);
    pigeonVisuals.push({ root: g, headPivot, wingL, wingR });
  }

  return {
    root,
    sync(world: LivingWorldState) {
      // Sync 10 NPCs
      for (let i = 0; i < world.npcs.length; i++) {
        const npc = world.npcs[i];
        const v = npcVisuals[i];
        v.root.position.set(npc.x, 0, npc.z);
        v.root.rotation.y = npc.yaw;
        const moving = npc.speed > 0.1;
        const swing = moving ? Math.sin(npc.walkPhase) * 0.55 : 0;
        v.leftLeg.rotation.x = swing;
        v.rightLeg.rotation.x = -swing;
        v.leftArm.rotation.x = -swing * 0.7;
        // Dog owner keeps leash arm angled gently forward
        v.rightArm.rotation.x = npc.hasDog ? -0.55 + swing * 0.25 : swing * 0.7;
        v.root.updateMatrixWorld(true);
      }

      // Sync 2 dogs + dynamic leash line
      for (let i = 0; i < world.dogs.length; i++) {
        const dog = world.dogs[i];
        const v = dogVisuals[i];
        const ownerV = npcVisuals[dog.ownerId];
        v.root.position.set(dog.x, 0, dog.z);
        v.root.rotation.y = dog.yaw;
        const stride = dog.speed > 0.15 ? Math.sin(dog.walkPhase) * 0.65 : 0;
        v.legs[0].rotation.x = stride;
        v.legs[1].rotation.x = -stride;
        v.legs[2].rotation.x = -stride;
        v.legs[3].rotation.x = stride;
        v.tail.rotation.y = Math.sin(dog.tailPhase) * 0.55;

        if (ownerV) {
          ownerV.handAnchor.getWorldPosition(_tmpHandWorld);
          v.leashPosAttr.setXYZ(0, _tmpHandWorld.x, _tmpHandWorld.y, _tmpHandWorld.z);
          v.leashPosAttr.setXYZ(
            1,
            dog.x + Math.sin(dog.yaw) * 0.25,
            0.46,
            dog.z + Math.cos(dog.yaw) * 0.25
          );
          v.leashPosAttr.needsUpdate = true;
        }
      }

      // Sync 4 cars
      for (let i = 0; i < world.cars.length; i++) {
        const car = world.cars[i];
        const v = carVisuals[i];
        v.root.position.set(car.x, 0.02, car.z);
        v.root.rotation.y = car.dir === 1 ? 0 : Math.PI;
        for (let w = 0; w < v.wheels.length; w++) {
          v.wheels[w].rotation.z = -car.wheelRot;
        }
        v.brakeLightMat.emissiveIntensity = car.braking ? 2.4 : 0.65;
      }

      // Sync 3 cats
      for (let i = 0; i < world.cats.length; i++) {
        const cat = world.cats[i];
        const v = catVisuals[i];
        v.root.position.set(cat.x, 0, cat.z);
        v.root.rotation.y = cat.yaw;
        const walking = cat.state === 'walk';
        const nap = cat.state === 'nap';
        v.bodyGroup.position.y = nap ? -0.08 : 0;
        const stride = walking ? Math.sin(cat.walkPhase) * 0.5 : 0;
        v.legs[0].rotation.x = stride;
        v.legs[1].rotation.x = -stride;
        v.legs[2].rotation.x = -stride;
        v.legs[3].rotation.x = stride;
        v.tail.rotation.y = Math.sin(cat.tailPhase) * 0.45;
      }

      // Sync 12 pigeons
      for (let i = 0; i < world.pigeons.length; i++) {
        const p = world.pigeons[i];
        const v = pigeonVisuals[i];
        v.root.position.set(p.x, p.y, p.z);
        v.root.rotation.y = p.yaw;
        if (p.state === 'fly') {
          const flap = Math.sin(p.wingPhase) * 0.95;
          v.wingL.rotation.z = flap;
          v.wingR.rotation.z = -flap;
          v.headPivot.rotation.x = 0;
        } else {
          v.wingL.rotation.z = -0.15;
          v.wingR.rotation.z = 0.15;
          v.headPivot.rotation.x =
            p.state === 'peck' ? Math.max(0, Math.sin(p.peckPhase)) * 0.85 : Math.sin(p.peckPhase) * 0.18;
        }
      }
    },
    dispose() {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}
