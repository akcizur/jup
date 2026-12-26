import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialLivingWorld, stepLivingWorld } from './livingWorld';

test('living world spawns exact requested entity counts', () => {
  const world = createInitialLivingWorld();
  assert.equal(world.npcs.length, 10, 'expected 10 NPCs');
  assert.equal(world.npcs.filter((n) => n.hasDog).length, 2, 'expected 2 NPCs with dogs');
  assert.equal(world.dogs.length, 2, 'expected 2 dogs');
  assert.equal(world.cars.length, 4, 'expected 4 cars');
  assert.equal(world.cats.length, 3, 'expected 3 cats');
  assert.equal(world.pigeons.length, 12, 'expected 12 pigeons');
});

test('living world updates NPC routines, cars move, dogs follow owners, and pigeons take flight when startled', () => {
  const world = createInitialLivingWorld();
  const startCarX = world.cars[0].x;
  const startNpcX = world.npcs[0].x;
  const p0 = world.pigeons[0];

  // Move player right next to pigeon 0 so flock takes off
  for (let i = 0; i < 40; i++) {
    stepLivingWorld(world, p0.x, p0.z, 0.04);
  }

  assert.notEqual(world.cars[0].x, startCarX, 'expected car to drive along road');
  assert.notEqual(world.npcs[0].x, startNpcX, 'expected NPC to walk along routine');

  const owner0 = world.npcs[world.dogs[0].ownerId];
  const dogDist = Math.hypot(world.dogs[0].x - owner0.x, world.dogs[0].z - owner0.z);
  assert.ok(dogDist < 2.2, `expected dog to stay near owner on leash, got ${dogDist.toFixed(2)}`);

  assert.equal(p0.state, 'fly', 'expected startled pigeon to fly');
  assert.ok(p0.y > 0.5, `expected flying pigeon above ground, got y=${p0.y.toFixed(2)}`);
});

test('cars yield when player stands in crosswalk ahead of them', () => {
  const world = createInitialLivingWorld();
  const car = world.cars[0]; // eastbound, lane z = 5.8
  car.x = -10.0;
  car.speed = car.cruiseSpeed;

  for (let i = 0; i < 30; i++) {
    stepLivingWorld(world, -6.0, 5.4, 0.04);
  }
  assert.equal(car.braking, true, 'expected car to brake for pedestrian in crosswalk');
  assert.ok(car.speed < car.cruiseSpeed * 0.5, 'expected car to slow down');
});
