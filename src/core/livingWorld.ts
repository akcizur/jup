/**
 * Pure TypeScript simulation for the living Czech sídliště:
 * - 10 NPCs with real-life daily routines (walking, shopping at 3 shops, resting, chatting, dog walking)
 * - 2 leashed dogs attached to 2 NPC owners
 * - 4 cars in two-lane traffic with crosswalk yield behavior
 * - 3 roaming/resting cats
 * - 12 pigeons in 3 flocks that peck and take flight when startled by the player or dogs
 */

export type NpcActivity = 'walk' | 'shop' | 'rest' | 'chat' | 'dog_walk';

export interface RoutineWaypoint {
  x: number;
  z: number;
  waitSec: number;
  activity: NpcActivity;
  label: string;
}

export interface NpcEntity {
  id: number;
  name: string;
  role: string;
  hasDog: boolean;
  coatColor: number;
  pantsColor: number;
  hairColor: number;
  hatColor: number | null;
  x: number;
  z: number;
  yaw: number;
  speed: number;
  walkSpeed: number;
  walkPhase: number;
  waypointIdx: number;
  waitTimer: number;
  activity: NpcActivity;
  activityLabel: string;
  waypoints: RoutineWaypoint[];
}

export interface DogEntity {
  id: number;
  ownerId: number;
  name: string;
  bodyColor: number;
  accentColor: number;
  x: number;
  z: number;
  yaw: number;
  walkPhase: number;
  tailPhase: number;
  speed: number;
}

export interface CarEntity {
  id: number;
  label: string;
  bodyColor: number;
  x: number;
  z: number;
  dir: 1 | -1; // +1 eastbound, -1 westbound
  speed: number;
  cruiseSpeed: number;
  wheelRot: number;
  braking: boolean;
  length: number;
}

export type CatState = 'sit' | 'walk' | 'nap';

export interface CatEntity {
  id: number;
  name: string;
  coatColor: number;
  accentColor: number;
  homeX: number;
  homeZ: number;
  x: number;
  z: number;
  yaw: number;
  targetX: number;
  targetZ: number;
  state: CatState;
  stateTimer: number;
  walkPhase: number;
  tailPhase: number;
}

export type PigeonState = 'peck' | 'strut' | 'fly';

export interface PigeonEntity {
  id: number;
  homeX: number;
  homeZ: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  state: PigeonState;
  stateTimer: number;
  wingPhase: number;
  peckPhase: number;
  orbitAngle: number;
  orbitRadius: number;
  targetHeight: number;
  tint: number;
}

export interface LivingWorldState {
  timeOfDayHours: number; // starts around 18:10 dusk, ticks slowly
  npcs: NpcEntity[];
  dogs: DogEntity[];
  cars: CarEntity[];
  cats: CatEntity[];
  pigeons: PigeonEntity[];
}

const ROAD_EAST_LANE_Z = 5.8;
const ROAD_WEST_LANE_Z = 3.0;
const ROAD_WRAP_X = 36;
const CROSSWALK_XS = [-6.0, 6.0];

function wrapAngle(a: number): number {
  let r = a % (Math.PI * 2);
  if (r > Math.PI) r -= Math.PI * 2;
  if (r < -Math.PI) r += Math.PI * 2;
  return r;
}

function dampAngle(cur: number, target: number, lambda: number, dt: number): number {
  const diff = wrapAngle(target - cur);
  return cur + diff * (1 - Math.exp(-lambda * dt));
}

function seededRand(seed: { v: number }): number {
  seed.v = (seed.v * 16807) % 2147483647;
  return (seed.v - 1) / 2147483646;
}

export function createInitialLivingWorld(): LivingWorldState {
  const npcs: NpcEntity[] = [
    // 1. Dog owner #1 (walks along North sidewalk, West crosswalk, South sidewalk)
    {
      id: 0,
      name: 'Petr',
      role: 'Pejskař',
      hasDog: true,
      coatColor: 0x3b5944,
      pantsColor: 0x262c34,
      hairColor: 0x4b3626,
      hatColor: 0x2b3440,
      x: -11.5,
      z: 0.5,
      yaw: Math.PI / 2,
      speed: 0,
      walkSpeed: 1.35,
      walkPhase: 0.2,
      waypointIdx: 1,
      waitTimer: 0,
      activity: 'dog_walk',
      activityLabel: 'Venčí psa',
      waypoints: [
        { x: -13.0, z: 0.5, waitSec: 1.8, activity: 'dog_walk', label: 'Venčí psa u Paneláku A' },
        { x: -6.0, z: 0.5, waitSec: 0.8, activity: 'dog_walk', label: 'Čeká u přechodu' },
        { x: -6.0, z: 8.2, waitSec: 0.4, activity: 'dog_walk', label: 'Přechází silnici' },
        { x: -14.0, z: 8.2, waitSec: 2.2, activity: 'dog_walk', label: 'Venčí psa u Paneláku C' },
        { x: -6.0, z: 8.2, waitSec: 0.6, activity: 'dog_walk', label: 'Vrací se přes přechod' },
        { x: -6.0, z: 0.5, waitSec: 0.4, activity: 'dog_walk', label: 'Směřuje do dvora' },
      ],
    },
    // 2. Dog owner #2 (walks around courtyard & bakery)
    {
      id: 1,
      name: 'Alena',
      role: 'Pejskařka',
      hasDog: true,
      coatColor: 0x8f433e,
      pantsColor: 0x2b313a,
      hairColor: 0x6c452d,
      hatColor: null,
      x: 3.0,
      z: -1.8,
      yaw: Math.PI / 2,
      speed: 0,
      walkSpeed: 1.25,
      walkPhase: 1.1,
      waypointIdx: 1,
      waitTimer: 0,
      activity: 'dog_walk',
      activityLabel: 'Venčí psa',
      waypoints: [
        { x: 1.8, z: -1.9, waitSec: 1.5, activity: 'dog_walk', label: 'Venčí psa u Potravin' },
        { x: 11.2, z: -1.8, waitSec: 2.4, activity: 'dog_walk', label: 'Venčí psa u Pekárny' },
        { x: 16.0, z: 0.4, waitSec: 2.0, activity: 'dog_walk', label: 'Jde kolem Paneláku B' },
        { x: 6.0, z: 0.5, waitSec: 0.5, activity: 'dog_walk', label: 'Jde přes dvůr' },
        { x: 6.0, z: 8.2, waitSec: 1.4, activity: 'dog_walk', label: 'Venčí psa na jihu' },
        { x: 13.0, z: 8.2, waitSec: 2.0, activity: 'dog_walk', label: 'Odpočívá se psem' },
        { x: 6.0, z: 8.2, waitSec: 0.4, activity: 'dog_walk', label: 'Vrací se domů' },
        { x: 6.0, z: 0.5, waitSec: 0.4, activity: 'dog_walk', label: 'Přechází silnici' },
      ],
    },
    // 3. Pensioner shopping at Potraviny, Pekárna, resting on bench
    {
      id: 2,
      name: 'Paní Nováková',
      role: 'Důchodkyně',
      hasDog: false,
      coatColor: 0x5d4f6e,
      pantsColor: 0x3a3f47,
      hairColor: 0xc2c8cf,
      hatColor: 0x736285,
      x: -1.5,
      z: -2.4,
      yaw: 0,
      speed: 0,
      walkSpeed: 0.95,
      walkPhase: 0.5,
      waypointIdx: 0,
      waitTimer: 3.0,
      activity: 'shop',
      activityLabel: 'Nakupuje v Potravinách',
      waypoints: [
        { x: 0.5, z: -2.3, waitSec: 4.5, activity: 'shop', label: 'Nakupuje v Potravinách' },
        { x: -3.4, z: -1.3, waitSec: 4.0, activity: 'rest', label: 'Odpočívá na lavičce' },
        { x: 8.5, z: -2.3, waitSec: 4.2, activity: 'shop', label: 'Vybírá pečivo v Pekárně' },
        { x: 6.0, z: 0.5, waitSec: 0.5, activity: 'walk', label: 'Jde k přechodu' },
        { x: 6.0, z: 8.2, waitSec: 0.5, activity: 'walk', label: 'Přechází silnici' },
        { x: -1.5, z: 9.4, waitSec: 4.0, activity: 'shop', label: 'Vyzvedává léky v Lékárně' },
        { x: 6.0, z: 8.2, waitSec: 0.5, activity: 'walk', label: 'Vrací se domů' },
        { x: 6.0, z: 0.5, waitSec: 0.4, activity: 'walk', label: 'Zpět na sever' },
      ],
    },
    // 4. Student walking from Panelák A to Lékárna & South block
    {
      id: 3,
      name: 'Tomáš',
      role: 'Student',
      hasDog: false,
      coatColor: 0x2f5f87,
      pantsColor: 0x1e242c,
      hairColor: 0x2a211b,
      hatColor: null,
      x: -9.5,
      z: -2.0,
      yaw: Math.PI,
      speed: 0,
      walkSpeed: 1.75,
      walkPhase: 2.0,
      waypointIdx: 1,
      waitTimer: 0,
      activity: 'walk',
      activityLabel: 'Spěchá na přechod',
      waypoints: [
        { x: -9.5, z: -2.2, waitSec: 1.6, activity: 'walk', label: 'Vychází z Paneláku A' },
        { x: -6.0, z: 0.5, waitSec: 0.5, activity: 'walk', label: 'Jde na přechod' },
        { x: -6.0, z: 8.2, waitSec: 0.3, activity: 'walk', label: 'Přechází silnici' },
        { x: -1.5, z: 9.5, waitSec: 3.5, activity: 'shop', label: 'Staví se v Lékárně' },
        { x: -11.5, z: 9.4, waitSec: 2.8, activity: 'chat', label: 'Čeká u Paneláku C' },
        { x: -6.0, z: 8.2, waitSec: 0.3, activity: 'walk', label: 'Vrací se domů' },
        { x: -6.0, z: 0.5, waitSec: 0.3, activity: 'walk', label: 'Zpět přes přechod' },
      ],
    },
    // 5. Mother shopping between Panelák B, Bakery, and Bench
    {
      id: 4,
      name: 'Eva',
      role: 'Obyvatelka',
      hasDog: false,
      coatColor: 0xb07c3d,
      pantsColor: 0x353b45,
      hairColor: 0x8c5a32,
      hatColor: null,
      x: 15.2,
      z: -1.8,
      yaw: -Math.PI / 2,
      speed: 0,
      walkSpeed: 1.35,
      walkPhase: 0.9,
      waypointIdx: 1,
      waitTimer: 0,
      activity: 'walk',
      activityLabel: 'Jde do Pekárny',
      waypoints: [
        { x: 16.5, z: -2.0, waitSec: 2.0, activity: 'walk', label: 'U Paneláku B' },
        { x: 8.5, z: -2.2, waitSec: 4.0, activity: 'shop', label: 'Nakupuje v Pekárně' },
        { x: 4.2, z: -1.4, waitSec: 3.5, activity: 'rest', label: 'Chvíli sedí na lavičce' },
        { x: 0.5, z: -2.2, waitSec: 4.0, activity: 'shop', label: 'Nakupuje v Potravinách' },
        { x: 4.2, z: -1.4, waitSec: 1.0, activity: 'walk', label: 'Vrací se domů' },
      ],
    },
    // 6. Worker heading from Panelák C across road to Potraviny
    {
      id: 5,
      name: 'Karel',
      role: 'Dělník',
      hasDog: false,
      coatColor: 0xc26e29,
      pantsColor: 0x2d333d,
      hairColor: 0x3c2e22,
      hatColor: 0x454d59,
      x: -10.0,
      z: 9.2,
      yaw: Math.PI / 2,
      speed: 0,
      walkSpeed: 1.5,
      walkPhase: 1.7,
      waypointIdx: 1,
      waitTimer: 0,
      activity: 'walk',
      activityLabel: 'Jde na nákup',
      waypoints: [
        { x: -12.0, z: 9.3, waitSec: 2.2, activity: 'walk', label: 'U Paneláku C' },
        { x: -6.0, z: 8.2, waitSec: 0.4, activity: 'walk', label: 'Jde k přechodu' },
        { x: -6.0, z: 0.5, waitSec: 0.4, activity: 'walk', label: 'Přechází silnici' },
        { x: 0.5, z: -2.2, waitSec: 4.5, activity: 'shop', label: 'Kupuje svačinu' },
        { x: -9.5, z: -2.0, waitSec: 3.0, activity: 'chat', label: 'Povídá si u vchodu' },
        { x: -6.0, z: 0.5, waitSec: 0.3, activity: 'walk', label: 'Jde domů' },
        { x: -6.0, z: 8.2, waitSec: 0.3, activity: 'walk', label: 'Přechází silnici' },
      ],
    },
    // 7. Baker stepping out of Pekárna & chatting near Potraviny
    {
      id: 6,
      name: 'Jana',
      role: 'Pekařka',
      hasDog: false,
      coatColor: 0xd4cfc4,
      pantsColor: 0x3d434c,
      hairColor: 0x5c3c24,
      hatColor: 0xe6e2d8,
      x: 8.5,
      z: -2.2,
      yaw: Math.PI,
      speed: 0,
      walkSpeed: 1.25,
      walkPhase: 0.3,
      waypointIdx: 0,
      waitTimer: 2.5,
      activity: 'shop',
      activityLabel: 'Pracuje u Pekárny',
      waypoints: [
        { x: 8.5, z: -2.2, waitSec: 5.0, activity: 'shop', label: 'Rovná výlohu Pekárny' },
        { x: 4.6, z: -1.6, waitSec: 3.0, activity: 'chat', label: 'Povídá si venku' },
        { x: 0.5, z: -2.3, waitSec: 3.2, activity: 'shop', label: 'Kontroluje zásoby v Potravinách' },
      ],
    },
    // 8. Postman making deliveries between all panel houses
    {
      id: 7,
      name: 'Martin',
      role: 'Pošták',
      hasDog: false,
      coatColor: 0x2f4d78,
      pantsColor: 0x252d3a,
      hairColor: 0x453528,
      hatColor: 0x21395c,
      x: 10.5,
      z: 9.2,
      yaw: -Math.PI / 2,
      speed: 0,
      walkSpeed: 1.6,
      walkPhase: 2.5,
      waypointIdx: 1,
      waitTimer: 0,
      activity: 'walk',
      activityLabel: 'Roznáší poštu',
      waypoints: [
        { x: 10.5, z: 9.3, waitSec: 2.8, activity: 'shop', label: 'Doručuje poštu (Panelák D)' },
        { x: 6.0, z: 8.2, waitSec: 0.3, activity: 'walk', label: 'Jde na přechod' },
        { x: 6.0, z: 0.5, waitSec: 0.3, activity: 'walk', label: 'Přechází silnici' },
        { x: 16.5, z: -2.1, waitSec: 2.8, activity: 'shop', label: 'Doručuje poštu (Panelák B)' },
        { x: -9.5, z: -2.1, waitSec: 2.8, activity: 'shop', label: 'Doručuje poštu (Panelák A)' },
        { x: -6.0, z: 0.5, waitSec: 0.3, activity: 'walk', label: 'Pokračuje na jih' },
        { x: -6.0, z: 8.2, waitSec: 0.3, activity: 'walk', label: 'Přechází silnici' },
        { x: -12.5, z: 9.3, waitSec: 2.8, activity: 'shop', label: 'Doručuje poštu (Panelák C)' },
      ],
    },
    // 9. Pharmacist stepping out for coffee/pastry across the street
    {
      id: 8,
      name: 'Lucie',
      role: 'Lékárnice',
      hasDog: false,
      coatColor: 0x458078,
      pantsColor: 0x333a44,
      hairColor: 0x302420,
      hatColor: null,
      x: -1.5,
      z: 9.3,
      yaw: 0,
      speed: 0,
      walkSpeed: 1.3,
      walkPhase: 0.8,
      waypointIdx: 0,
      waitTimer: 3.0,
      activity: 'shop',
      activityLabel: 'U Lékárny',
      waypoints: [
        { x: -1.5, z: 9.4, waitSec: 5.0, activity: 'shop', label: 'U vchodu Lékárny' },
        { x: -6.0, z: 8.2, waitSec: 0.4, activity: 'walk', label: 'Jde pro pečivo' },
        { x: -6.0, z: 0.5, waitSec: 0.4, activity: 'walk', label: 'Přechází silnici' },
        { x: 8.5, z: -2.2, waitSec: 3.5, activity: 'shop', label: 'Kupuje kávu v Pekárně' },
        { x: 6.0, z: 0.5, waitSec: 0.3, activity: 'walk', label: 'Vrací se do Lékárny' },
        { x: 6.0, z: 8.2, waitSec: 0.3, activity: 'walk', label: 'Přechází silnici' },
      ],
    },
    // 10. Estate caretaker checking benches & lamps
    {
      id: 9,
      name: 'Josef',
      role: 'Údržbář',
      hasDog: false,
      coatColor: 0x5c6642,
      pantsColor: 0x2d302c,
      hairColor: 0x8f9499,
      hatColor: 0x485233,
      x: -3.2,
      z: 0.2,
      yaw: 0,
      speed: 0,
      walkSpeed: 1.15,
      walkPhase: 1.4,
      waypointIdx: 1,
      waitTimer: 0,
      activity: 'walk',
      activityLabel: 'Obchůzka sídliště',
      waypoints: [
        { x: -3.6, z: -0.9, waitSec: 3.5, activity: 'rest', label: 'Kontroluje lavičku' },
        { x: -14.5, z: -1.0, waitSec: 3.0, activity: 'chat', label: 'Kontroluje osvětlení' },
        { x: 1.5, z: -1.0, waitSec: 2.5, activity: 'walk', label: 'Uklízí před Potravinami' },
        { x: 13.0, z: -1.2, waitSec: 3.2, activity: 'rest', label: 'Obchůzka u Paneláku B' },
      ],
    },
  ];

  // 2 dogs paired with NPC #0 (Petr) and NPC #1 (Alena)
  const dogs: DogEntity[] = [
    {
      id: 0,
      ownerId: 0,
      name: 'Rex',
      bodyColor: 0x9b6b3e,
      accentColor: 0x4a2f1a,
      x: npcs[0].x + 0.9,
      z: npcs[0].z + 0.45,
      yaw: npcs[0].yaw,
      walkPhase: 0,
      tailPhase: 0,
      speed: 0,
    },
    {
      id: 1,
      ownerId: 1,
      name: 'Punťa',
      bodyColor: 0xd9cbb8,
      accentColor: 0x3b332d,
      x: npcs[1].x + 0.85,
      z: npcs[1].z - 0.45,
      yaw: npcs[1].yaw,
      walkPhase: 1.2,
      tailPhase: 2.1,
      speed: 0,
    },
  ];

  // 4 cars in two-lane Czech sídliště traffic (classic muted vintage colors)
  const cars: CarEntity[] = [
    {
      id: 0,
      label: 'Škoda 120 (žlutá)',
      bodyColor: 0xc99c3c,
      x: -18,
      z: ROAD_EAST_LANE_Z,
      dir: 1,
      speed: 5.2,
      cruiseSpeed: 5.4,
      wheelRot: 0,
      braking: false,
      length: 3.8,
    },
    {
      id: 1,
      label: 'Favorit (červený)',
      bodyColor: 0xa13b35,
      x: 10,
      z: ROAD_EAST_LANE_Z,
      dir: 1,
      speed: 4.8,
      cruiseSpeed: 4.8,
      wheelRot: 0,
      braking: false,
      length: 3.7,
    },
    {
      id: 2,
      label: 'Lada (modrá)',
      bodyColor: 0x466d8c,
      x: 16,
      z: ROAD_WEST_LANE_Z,
      dir: -1,
      speed: 5.6,
      cruiseSpeed: 5.6,
      wheelRot: 0,
      braking: false,
      length: 3.9,
    },
    {
      id: 3,
      label: 'Kombi (krémové)',
      bodyColor: 0xcfc9ba,
      x: -12,
      z: ROAD_WEST_LANE_Z,
      dir: -1,
      speed: 4.6,
      cruiseSpeed: 4.6,
      wheelRot: 0,
      braking: false,
      length: 4.1,
    },
  ];

  // 3 roaming/resting cats around the courtyard and shops
  const cats: CatEntity[] = [
    {
      id: 0,
      name: 'Micka',
      coatColor: 0xc47b3a,
      accentColor: 0xefe3d0,
      homeX: 6.2,
      homeZ: -2.0,
      x: 6.2,
      z: -2.0,
      yaw: 0.6,
      targetX: 7.4,
      targetZ: -1.5,
      state: 'sit',
      stateTimer: 4.0,
      walkPhase: 0,
      tailPhase: 0.4,
    },
    {
      id: 1,
      name: 'Mourek',
      coatColor: 0x26292e,
      accentColor: 0xebeef2,
      homeX: -4.9,
      homeZ: -2.1,
      x: -4.9,
      z: -2.1,
      yaw: -0.9,
      targetX: -3.9,
      targetZ: -1.9,
      state: 'walk',
      stateTimer: 3.2,
      walkPhase: 1.0,
      tailPhase: 1.9,
    },
    {
      id: 2,
      name: 'Šedivák',
      coatColor: 0x767d87,
      accentColor: 0x454b54,
      homeX: 2.8,
      homeZ: 9.5,
      x: 2.8,
      z: 9.5,
      yaw: 2.2,
      targetX: 4.1,
      targetZ: 9.2,
      state: 'nap',
      stateTimer: 5.5,
      walkPhase: 0.2,
      tailPhase: 3.1,
    },
  ];

  // 12 pigeons gathered in 3 flocks of 4 around the plaza, crosswalk & bakery
  const seed = { v: 20261225 };
  const flockCenters = [
    { x: -1.8, z: -0.4 }, // by Potraviny / plaza
    { x: 9.8, z: -0.6 },  // by Pekárna
    { x: -8.2, z: 8.8 },  // South sidewalk near Panelák C
  ];
  const pigeons: PigeonEntity[] = [];
  for (let i = 0; i < 12; i++) {
    const fc = flockCenters[Math.floor(i / 4)];
    const angle = seededRand(seed) * Math.PI * 2;
    const dist = 0.4 + seededRand(seed) * 1.4;
    const px = fc.x + Math.cos(angle) * dist;
    const pz = fc.z + Math.sin(angle) * dist;
    pigeons.push({
      id: i,
      homeX: fc.x,
      homeZ: fc.z,
      x: px,
      y: 0,
      z: pz,
      yaw: seededRand(seed) * Math.PI * 2,
      state: i % 3 === 0 ? 'strut' : 'peck',
      stateTimer: 1.5 + seededRand(seed) * 3.0,
      wingPhase: seededRand(seed) * Math.PI * 2,
      peckPhase: seededRand(seed) * Math.PI * 2,
      orbitAngle: angle,
      orbitRadius: 2.4 + seededRand(seed) * 2.2,
      targetHeight: 2.6 + seededRand(seed) * 1.8,
      tint: i % 2 === 0 ? 0x828c99 : 0x6f7885,
    });
  }

  return {
    timeOfDayHours: 18.25,
    npcs,
    dogs,
    cars,
    cats,
    pigeons,
  };
}

/**
 * Steps the entire living sídliště simulation forward by dt seconds.
 */
export function stepLivingWorld(
  world: LivingWorldState,
  playerX: number,
  playerZ: number,
  rawDt: number
): void {
  const dt = Math.min(Math.max(rawDt, 0), 0.05);
  if (dt <= 0) return;

  // Gentle simulated clock progression (1 game minute per ~4 real seconds)
  world.timeOfDayHours = (world.timeOfDayHours + dt / 240) % 24;

  // --- 1. Step 10 NPCs along their daily roleplay routines ---
  for (let i = 0; i < world.npcs.length; i++) {
    const npc = world.npcs[i];
    const wp = npc.waypoints[npc.waypointIdx];
    const dx = wp.x - npc.x;
    const dz = wp.z - npc.z;
    const dist = Math.hypot(dx, dz);

    if (dist < 0.28) {
      npc.speed = 0;
      npc.activity = wp.activity;
      npc.activityLabel = wp.label;
      if (npc.waitTimer <= 0) {
        npc.waitTimer = wp.waitSec;
      } else {
        npc.waitTimer -= dt;
        if (npc.waitTimer <= 0) {
          npc.waypointIdx = (npc.waypointIdx + 1) % npc.waypoints.length;
        }
      }
      // Subtle idle turn toward nearby shopfront when shopping
      if (wp.activity === 'shop') {
        const shopYaw = wp.z < 4.4 ? Math.PI : 0;
        npc.yaw = dampAngle(npc.yaw, shopYaw, 3.5, dt);
      }
    } else {
      const step = Math.min(dist, npc.walkSpeed * dt);
      npc.x += (dx / dist) * step;
      npc.z += (dz / dist) * step;
      npc.speed = npc.walkSpeed;
      npc.activity = npc.hasDog ? 'dog_walk' : 'walk';
      npc.activityLabel = wp.label;
      const desiredYaw = Math.atan2(dx, dz);
      npc.yaw = dampAngle(npc.yaw, desiredYaw, 8.0, dt);
      npc.walkPhase += dt * npc.walkSpeed * 5.2;
    }
  }

  // --- 2. Step 2 leashed dogs attached to their NPC owners ---
  for (let i = 0; i < world.dogs.length; i++) {
    const dog = world.dogs[i];
    const owner = world.npcs[dog.ownerId];
    if (!owner) continue;

    // Desired trot spot slightly ahead and to the side of owner
    const fwdX = Math.sin(owner.yaw);
    const fwdZ = Math.cos(owner.yaw);
    const rightX = Math.cos(owner.yaw);
    const rightZ = -Math.sin(owner.yaw);
    const side = i === 0 ? 1 : -1;
    const goalX = owner.x + fwdX * 0.85 + rightX * (0.65 * side);
    const goalZ = owner.z + fwdZ * 0.85 + rightZ * (0.65 * side);

    const dx = goalX - dog.x;
    const dz = goalZ - dog.z;
    const dist = Math.hypot(dx, dz);
    if (dist > 0.08) {
      const move = Math.min(dist, Math.max(owner.walkSpeed * 1.25, dist * 2.5) * dt);
      dog.x += (dx / dist) * move;
      dog.z += (dz / dist) * move;
      dog.speed = move / Math.max(dt, 0.001);
      dog.yaw = dampAngle(dog.yaw, Math.atan2(dx, dz), 9.0, dt);
      dog.walkPhase += dt * (4.0 + dog.speed * 5.5);
    } else {
      dog.speed = 0;
      dog.yaw = dampAngle(dog.yaw, owner.yaw, 5.0, dt);
    }
    dog.tailPhase += dt * (dog.speed > 0.2 ? 12.0 : 5.5);
  }

  // --- 3. Step 4 cars with crosswalk yield & spacing ---
  for (let i = 0; i < world.cars.length; i++) {
    const car = world.cars[i];
    let shouldBrake = false;

    // Check if player or any NPC is crossing near a crosswalk directly ahead
    for (let c = 0; c < CROSSWALK_XS.length; c++) {
      const cwX = CROSSWALK_XS[c];
      const ahead = (cwX - car.x) * car.dir;
      if (ahead > 1.2 && ahead < 6.8) {
        // Check player in road near crosswalk
        if (Math.abs(playerX - cwX) < 2.2 && playerZ > 1.4 && playerZ < 7.6) {
          shouldBrake = true;
          break;
        }
        // Check NPCs in road near crosswalk
        for (let n = 0; n < world.npcs.length; n++) {
          const npc = world.npcs[n];
          if (Math.abs(npc.x - cwX) < 2.0 && npc.z > 1.4 && npc.z < 7.6) {
            shouldBrake = true;
            break;
          }
        }
      }
      if (shouldBrake) break;
    }

    // Keep safe following distance behind another car in the same lane
    for (let j = 0; j < world.cars.length; j++) {
      if (i === j) continue;
      const other = world.cars[j];
      if (other.dir !== car.dir) continue;
      const gap = (other.x - car.x) * car.dir;
      if (gap > 0 && gap < 8.5) {
        shouldBrake = true;
        break;
      }
    }

    car.braking = shouldBrake;
    const targetSpeed = shouldBrake ? 0 : car.cruiseSpeed;
    const accel = shouldBrake ? 6.5 : 3.2;
    car.speed += (targetSpeed - car.speed) * (1 - Math.exp(-accel * dt));
    car.x += car.dir * car.speed * dt;
    car.wheelRot += car.speed * dt * 2.7;

    if (car.dir === 1 && car.x > ROAD_WRAP_X) car.x = -ROAD_WRAP_X;
    if (car.dir === -1 && car.x < -ROAD_WRAP_X) car.x = ROAD_WRAP_X;
  }

  // --- 4. Step 3 cats (sit, nap, gentle prowl around home anchor) ---
  for (let i = 0; i < world.cats.length; i++) {
    const cat = world.cats[i];
    cat.stateTimer -= dt;
    cat.tailPhase += dt * (cat.state === 'walk' ? 4.2 : 2.1);

    if (cat.state === 'walk') {
      const dx = cat.targetX - cat.x;
      const dz = cat.targetZ - cat.z;
      const d = Math.hypot(dx, dz);
      if (d < 0.12 || cat.stateTimer <= 0) {
        cat.state = (i + Math.floor(world.timeOfDayHours * 10)) % 2 === 0 ? 'sit' : 'nap';
        cat.stateTimer = 3.5 + (i % 3) * 1.4;
      } else {
        const s = Math.min(d, 0.72 * dt);
        cat.x += (dx / d) * s;
        cat.z += (dz / d) * s;
        cat.yaw = dampAngle(cat.yaw, Math.atan2(dx, dz), 7.5, dt);
        cat.walkPhase += dt * 7.5;
      }
    } else if (cat.stateTimer <= 0) {
      cat.state = 'walk';
      cat.stateTimer = 4.2;
      const a = cat.tailPhase * 1.7 + i * 2.1;
      cat.targetX = cat.homeX + Math.cos(a) * 1.7;
      cat.targetZ = cat.homeZ + Math.sin(a) * 0.8;
    }
  }

  // --- 5. Step 12 pigeons (peck, strut, scatter into circular flight when startled) ---
  for (let i = 0; i < world.pigeons.length; i++) {
    const p = world.pigeons[i];

    // Check proximity to player or dogs to startle flock
    let startled = Math.hypot(playerX - p.x, playerZ - p.z) < 2.5;
    if (!startled) {
      for (let d = 0; d < world.dogs.length; d++) {
        if (Math.hypot(world.dogs[d].x - p.x, world.dogs[d].z - p.z) < 2.4) {
          startled = true;
          break;
        }
      }
    }

    if (startled && p.state !== 'fly') {
      p.state = 'fly';
      p.stateTimer = 3.2 + (i % 4) * 0.65;
    }

    if (p.state === 'fly') {
      p.stateTimer -= dt;
      p.orbitAngle += dt * (1.25 + (i % 3) * 0.18);
      p.wingPhase += dt * 26.0;
      const gx = p.homeX + Math.cos(p.orbitAngle) * p.orbitRadius;
      const gz = p.homeZ + Math.sin(p.orbitAngle) * p.orbitRadius;
      const gy = p.stateTimer > 0.9 ? p.targetHeight : 0.05;
      const dx = gx - p.x;
      const dz = gz - p.z;
      p.x += dx * (1 - Math.exp(-3.2 * dt));
      p.z += dz * (1 - Math.exp(-3.2 * dt));
      p.y += (gy - p.y) * (1 - Math.exp(-2.8 * dt));
      if (Math.hypot(dx, dz) > 0.04) {
        p.yaw = dampAngle(p.yaw, Math.atan2(dx, dz), 9.0, dt);
      }
      if (p.stateTimer <= 0 && p.y < 0.14) {
        p.y = 0;
        p.state = 'peck';
        p.stateTimer = 2.5 + (i % 4) * 0.9;
      }
    } else {
      p.y = 0;
      p.stateTimer -= dt;
      p.peckPhase += dt * (p.state === 'peck' ? 7.5 : 3.2);
      if (p.state === 'strut') {
        const moveAngle = p.yaw;
        const nx = p.x + Math.sin(moveAngle) * 0.35 * dt;
        const nz = p.z + Math.cos(moveAngle) * 0.35 * dt;
        if (Math.hypot(nx - p.homeX, nz - p.homeZ) < 2.2) {
          p.x = nx;
          p.z = nz;
        } else {
          p.yaw = wrapAngle(p.yaw + Math.PI * 0.75);
        }
      }
      if (p.stateTimer <= 0) {
        if (p.state === 'peck') {
          p.state = 'strut';
          p.stateTimer = 1.6 + (i % 3) * 0.7;
          p.yaw = wrapAngle(p.yaw + ((i % 2 === 0 ? 1 : -1) * 1.1));
        } else {
          p.state = 'peck';
          p.stateTimer = 2.2 + (i % 4) * 0.6;
        }
      }
    }
  }
}

export function findNearestNpc(
  world: LivingWorldState,
  x: number,
  z: number,
  maxDist = 3.2
): NpcEntity | null {
  let best: NpcEntity | null = null;
  let bestD = maxDist;
  for (let i = 0; i < world.npcs.length; i++) {
    const npc = world.npcs[i];
    const d = Math.hypot(npc.x - x, npc.z - z);
    if (d < bestD) {
      bestD = d;
      best = npc;
    }
  }
  return best;
}

export function formatWorldClock(hours: number): string {
  const h = Math.floor(hours) % 24;
  const m = Math.floor((hours - Math.floor(hours)) * 60) % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}
