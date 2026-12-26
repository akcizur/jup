import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeBlendWeights,
  COURSE,
  createInitialState,
  getIsometricYawRadians,
  isInsideBuilding,
  sampleGround,
  screenInputToWorld,
  stepLocomotion,
  triggerClipPreview,
  triggerInteractable,
  wrapIsoAngleIndex,
} from './locomotion';
import { DEFAULT_CONFIG, type InputSnapshot } from './types';

const EMPTY_INPUT: InputSnapshot = {
  moveX: 0,
  moveZ: 0,
  sprint: false,
  crouchToggle: false,
  jumpPressed: false,
  interactPressed: false,
  attackPressed: false,
  blockHeld: false,
};

test('computeBlendWeights returns 100% idle at origin', () => {
  const w = computeBlendWeights(0, 0);
  assert.equal(w.idle, 1);
  assert.equal(w.walkFwd, 0);
  assert.equal(w.runFwd, 0);
});

test('computeBlendWeights balances forward walk and full run thresholds', () => {
  const walk = computeBlendWeights(0, 0.4);
  assert.equal(walk.idle, 0);
  assert.equal(walk.walkFwd, 1);
  assert.equal(walk.runFwd, 0);

  const run = computeBlendWeights(0, 1.0);
  assert.equal(run.walkFwd, 0);
  assert.equal(run.runFwd, 1);

  const diag = computeBlendWeights(1, 1);
  assert.ok(diag.runFwd > 0.4 && diag.runRight > 0.4);
});

test('sídliště layout has strictly single-story buildings including 3 enterable shops', () => {
  assert.ok(COURSE.buildings.length >= 6);
  for (const b of COURSE.buildings) {
    assert.ok(b.height <= 3.6, `expected single-story building height for ${b.name}, got ${b.height}`);
  }
  const shops = COURSE.buildings.filter((b) => b.kind !== 'panelak');
  assert.equal(shops.length, 3);
  assert.ok(shops.every((s) => s.enterable));
});

test('sampleGround detects road, crosswalks, sidewalks, shops, panel house, and grass', () => {
  assert.equal(sampleGround(0.5, 0.4).surface, 'Chodník');
  assert.equal(sampleGround(-6.0, 4.4).surface, 'Přechod');
  assert.equal(sampleGround(6.0, 4.4).surface, 'Přechod');
  assert.equal(sampleGround(0.0, 4.4).surface, 'Silnice');
  assert.equal(sampleGround(-19.0, -4.0).surface, 'Sídliště · zeleň');

  assert.equal(sampleGround(-9.5, -6.0).surface, 'Panelák A');
  assert.equal(sampleGround(0.5, -5.5).surface, 'Potraviny');
  assert.equal(sampleGround(8.5, -5.5).surface, 'Pekárna');
  assert.equal(sampleGround(-1.5, 12.5).surface, 'Lékárna');
});

test('stepLocomotion handles jump -> fall -> land -> locomotion cycle across frame rates', () => {
  for (const dt of [0.004, 0.008, 0.016, 0.02, 0.033]) {
    const state = createInitialState();
    const seenStates = new Set<string>();

    stepLocomotion(state, { ...EMPTY_INPUT, jumpPressed: true }, DEFAULT_CONFIG, dt);
    assert.equal(state.activeState, 'Jump', `dt=${dt}: expected Jump on takeoff`);
    assert.equal(state.isGrounded, false, `dt=${dt}: expected airborne on takeoff`);
    assert.equal(state.lastEventTag, 'JumpTakeoff');

    const totalSteps = Math.ceil(1.6 / dt);
    for (let i = 0; i < totalSteps; i++) {
      stepLocomotion(state, EMPTY_INPUT, DEFAULT_CONFIG, dt);
      seenStates.add(state.activeState);
    }

    assert.ok(seenStates.has('Fall'), `dt=${dt}: expected to enter Fall state`);
    assert.ok(seenStates.has('Land'), `dt=${dt}: expected to enter Land state`);
    assert.equal(state.isGrounded, true, `dt=${dt}: expected grounded after landing`);
    assert.equal(state.activeState, 'Locomotion', `dt=${dt}: expected clean return to Locomotion`);
    assert.ok(state.events.some((e) => e.tag === 'LandImpact'), `dt=${dt}: expected LandImpact event`);
  }
});

test('stepLocomotion toggles crouch and updates speed ratio correctly', () => {
  const state = createInitialState();
  stepLocomotion(state, { ...EMPTY_INPUT, crouchToggle: true }, DEFAULT_CONFIG, 0.016);
  assert.equal(state.isCrouching, true);
  assert.equal(state.activeState, 'CrouchBlend');

  for (let i = 0; i < 30; i++) {
    stepLocomotion(state, { ...EMPTY_INPUT, moveZ: 1 }, DEFAULT_CONFIG, 0.03);
  }
  assert.ok(state.speedParam > 0.15 && state.speedParam < 0.35);
  assert.ok(state.z < 0.3);
});

test('triggerClipPreview transitions into combat Death and wakes via GetUp', () => {
  const state = createInitialState();
  triggerClipPreview(state, 'death', DEFAULT_CONFIG);
  assert.equal(state.activeState, 'Death');
  assert.equal(state.lastEventTag, 'CharacterDefeated');

  stepLocomotion(state, { ...EMPTY_INPUT, jumpPressed: true }, DEFAULT_CONFIG, 0.016);
  assert.equal(state.activeState, 'GetUp');
});

test('interactables trigger matching states and track unique completion IDs', () => {
  const state = createInitialState();
  assert.equal(state.interactables.length, 3);

  triggerInteractable(state, 'button_console', DEFAULT_CONFIG);
  triggerInteractable(state, 'button_console', DEFAULT_CONFIG);
  assert.equal(state.activeState, 'Interact');
  assert.equal(state.completedStationIds.length, 1);

  triggerInteractable(state, 'pickup_crate', DEFAULT_CONFIG);
  assert.equal(state.cubePickedUp, true);
  assert.equal(state.completedStationIds.length, 2);

  triggerInteractable(state, 'lever_station', DEFAULT_CONFIG);
  assert.equal(state.completedStationIds.length, 3);
});

test('enterable shops and Panelák A open sliding doors automatically and switch isIndoor', () => {
  const shop = COURSE.buildings.find((b) => b.id === 'shop_potraviny')!;
  assert.equal(isInsideBuilding(shop.doorXCenter, shop.zMin + 2), true);
  assert.equal(isInsideBuilding(shop.doorXCenter, shop.zMax + 2), false);

  const state = createInitialState();
  state.x = shop.doorXCenter;
  state.z = shop.zMax + 1.8;
  for (let i = 0; i < 30; i++) {
    stepLocomotion(state, EMPTY_INPUT, DEFAULT_CONFIG, 0.04);
  }
  assert.ok(state.buildingDoorOpenAmount > 0.85);

  for (let i = 0; i < 45; i++) {
    stepLocomotion(state, { ...EMPTY_INPUT, moveZ: 1 }, DEFAULT_CONFIG, 0.04);
  }
  assert.equal(state.isIndoor, true);
  assert.equal(state.surfaceName, 'Potraviny');

  // Walk back out onto sidewalk (30 frames @ sprint lands cleanly on sidewalk in front of Potraviny)
  for (let i = 0; i < 30; i++) {
    stepLocomotion(state, { ...EMPTY_INPUT, moveZ: -1, sprint: true }, DEFAULT_CONFIG, 0.04);
  }
  assert.equal(state.isIndoor, false);
  assert.equal(state.surfaceName, 'Chodník');
});

test('isometric angle helpers wrap across 4 90-degree views and map WASD camera-relatively', () => {
  assert.equal(wrapIsoAngleIndex(0), 0);
  assert.equal(wrapIsoAngleIndex(4), 0);
  assert.equal(wrapIsoAngleIndex(-1), 3);
  assert.equal(wrapIsoAngleIndex(5), 1);

  const yaw0 = getIsometricYawRadians(0);
  const yaw1 = getIsometricYawRadians(1);
  assert.ok(Math.abs(yaw1 - yaw0 - Math.PI / 2) < 1e-6);

  const fwd0 = screenInputToWorld(0, 1, 0);
  assert.ok(Math.abs(fwd0.moveX) < 1e-6 && Math.abs(fwd0.moveZ - 1) < 1e-6);
  const right0 = screenInputToWorld(1, 0, 0);
  assert.ok(Math.abs(right0.moveX - 1) < 1e-6 && Math.abs(right0.moveZ) < 1e-6);
});
