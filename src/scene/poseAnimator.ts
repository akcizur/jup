import * as THREE from 'three';
import type { LocomotionState } from '../core/types';
import type { HumanoidRig } from './humanoidRig';

// Zero-GC scratch buffers & per-rig ungrounded hips height cache
const _solePt = new THREE.Vector3();
const _rawHipsYMap = new WeakMap<HumanoidRig, number>();
const HEEL_LOCAL_Z = 0.071;
const TOE_LOCAL_Z = -0.167;
const SOLE_LOCAL_Y = -0.06;

function dampVal(cur: number, target: number, k: number): number {
  return cur + (target - cur) * k;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

/**
 * Right-handed Three.js biomechanical joint conventions (+X right, +Y up, -Z forward):
 *
 *   SPINE / CHEST / HEAD (+Y up):
 *     rotation.x < 0  => lean FORWARD (-Z)
 *     rotation.x > 0  => lean BACKWARD (+Z)
 *     rotation.y < 0  => turn LEFT side FORWARD (-Z)
 *     rotation.y > 0  => turn RIGHT side FORWARD (-Z)
 *
 *   HIPS (pelvis, left hip at -X, right hip at +X):
 *     rotation.y < 0  => LEFT hip forward (-Z) (matches left leg swing forward!)
 *     rotation.y > 0  => RIGHT hip forward (-Z) (matches right leg swing forward!)
 *
 *   CLAVICLE (left points -X, right points +X):
 *     Left:  rotation.z < 0 raises UP,  rotation.y < 0 reaches FORWARD (-Z)
 *     Right: rotation.z > 0 raises UP,  rotation.y > 0 reaches FORWARD (-Z)
 *
 *   HIP / SHOULDER (-Y down):
 *     rotation.x > 0  => swings FORWARD (-Z)
 *     rotation.x < 0  => swings BACKWARD (+Z)
 *     Left Z < 0 raises outward (-X), Right Z > 0 raises outward (+X)
 *
 *   KNEE (-Y down):
 *     rotation.x <= 0 => bends BACKWARD (+Z) [NEVER POSITIVE]
 *
 *   ELBOW (-Y down):
 *     rotation.x >= 0 => bends FORWARD/UP (-Z) [NEVER NEGATIVE]
 *
 *   FOOT (-Z toe forward):
 *     rotation.x > 0  => toes UP (dorsiflexion, heel strike)
 *     rotation.x < 0  => toes DOWN (plantarflexion, toe-off)
 */
interface PoseTarget {
  hipsY: number;
  hipsZ: number;
  hipsRotX: number;
  hipsRotY: number;
  hipsRotZ: number;
  spineRotX: number;
  spineRotY: number;
  spineRotZ: number;
  chestRotX: number;
  chestRotY: number;
  headRotX: number;
  headRotY: number;
  clavLZ: number;
  clavRZ: number;
  clavLY: number;
  clavRY: number;
  shLX: number;
  shLY: number;
  shLZ: number;
  elLX: number;
  shRX: number;
  shRY: number;
  shRZ: number;
  elRX: number;
  hipLX: number;
  hipLZ: number;
  knLX: number;
  ftLX: number;
  hipRX: number;
  hipRZ: number;
  knRX: number;
  ftRX: number;
}

const ZERO_POSE: PoseTarget = {
  hipsY: 0.96,
  hipsZ: 0,
  hipsRotX: 0,
  hipsRotY: 0,
  hipsRotZ: 0,
  spineRotX: 0,
  spineRotY: 0,
  spineRotZ: 0,
  chestRotX: 0,
  chestRotY: 0,
  headRotX: 0,
  headRotY: 0,
  clavLZ: 0,
  clavRZ: 0,
  clavLY: 0,
  clavRY: 0,
  shLX: 0,
  shLY: 0,
  shLZ: -0.07,
  elLX: 0.16,
  shRX: 0,
  shRY: 0,
  shRZ: 0.07,
  elRX: 0.16,
  hipLX: 0,
  hipLZ: 0,
  knLX: -0.04,
  ftLX: 0,
  hipRX: 0,
  hipRZ: 0,
  knRX: -0.04,
  ftRX: 0,
};

const targetPose: PoseTarget = { ...ZERO_POSE };

export function updateHumanoidPose(rig: HumanoidRig, state: LocomotionState, dt: number): void {
  Object.assign(targetPose, ZERO_POSE);
  targetPose.hipsY = rig.baseHipsY;

  const t = state.elapsed;
  const st = state.stateTime;
  const dur = Math.max(0.15, state.activeClipDuration);
  const p = clamp(st / dur, 0, 1);
  const ph = state.cyclePhase * Math.PI * 2;
  const speed = state.speedParam;
  const clip = state.activeClipId;

  const breath = Math.sin(t * 2.0);
  const sway = Math.sin(t * 0.9);

  switch (state.activeState) {
    case 'Locomotion': {
      if (speed < 0.05 && (!clip || clip === 'idle')) {
        // Relaxed natural athletic Idle stance with subtle weight shift & breathing
        targetPose.hipsY = rig.baseHipsY - 0.01 + breath * 0.006;
        targetPose.hipsRotZ = sway * 0.022;
        targetPose.spineRotZ = -sway * 0.018;
        targetPose.spineRotX = -0.025 + breath * 0.012;
        targetPose.chestRotX = 0.018 - breath * 0.014;
        targetPose.headRotY = Math.sin(t * 0.55) * 0.07;
        targetPose.headRotX = 0.01 + breath * 0.008;
        targetPose.clavLZ = -breath * 0.018;
        targetPose.clavRZ = breath * 0.018;
        targetPose.shLX = 0.04;
        targetPose.shLZ = -0.1 - breath * 0.012;
        targetPose.elLX = 0.24;
        targetPose.shRX = -0.03;
        targetPose.shRZ = 0.1 + breath * 0.012;
        targetPose.elRX = 0.22;
        targetPose.hipLZ = -0.042;
        targetPose.hipRZ = 0.042;
        targetPose.hipLX = 0.035;
        targetPose.hipRX = -0.035;
        targetPose.knLX = -0.06;
        targetPose.knRX = -0.03;
        targetPose.ftLX = 0.025;
        targetPose.ftRX = 0.065;
      } else {
        // Continuous Walk -> Run biomechanical gait cycle:
        //   ph = 0       => sin=0, cos=+1 => Left leg MID-SWING (knee flexed HIGH forward!)
        //   ph = PI/2    => sin=+1, cos=0 => Left leg HEEL-STRIKE (extended forward, toes up)
        //   ph = PI      => sin=0, cos=-1 => Left leg MID-STANCE (straight under body, hips HIGH in walk)
        //   ph = 3*PI/2  => sin=-1, cos=0 => Left leg TOE-OFF (extended behind, toes pushing down)
        const runBlend = clamp((speed - 0.36) / 0.48, 0, 1);
        const amp = clamp(speed * 1.2, 0.22, 1.0);
        const isStairs = state.surfaceName === 'Schody' || clip === 'stairs_up' || clip === 'stairs_down';
        const isBack = clip === 'walk_back' || clip === 'run_back';
        const isLeft = clip === 'walk_left' || clip === 'run_left';
        const isRight = clip === 'walk_right' || clip === 'run_right';

        const dirSign = isBack ? -1 : 1;
        const sinL = Math.sin(ph) * dirSign;
        const sinR = Math.sin(ph + Math.PI) * dirSign;
        const cosL = Math.cos(ph) * dirSign;
        const cosR = Math.cos(ph + Math.PI) * dirSign;

        // Anatomically calibrated hip, knee, lean & arm amplitudes
        const hipFwdAmp = (0.44 + runBlend * 0.42) * amp;
        const hipBackAmp = (0.34 + runBlend * 0.34) * amp;
        const kneeSwingMax = (0.86 + runBlend * 0.72 + (isStairs ? 0.32 : 0)) * amp;
        const kneeImpact = (0.14 + runBlend * 0.16) * amp;
        const bounceAmp = (0.044 + runBlend * 0.068) * amp;
        const isStairsDown = clip === 'stairs_down';
        const leanForward = isStairsDown
          ? 0.05 * amp
          : -(0.065 + runBlend * 0.2 + (isStairs ? 0.11 : 0)) * amp * dirSign;
        const armSwingAmp = (0.46 + runBlend * 0.54) * amp;
        const baseElbow = 0.36 + runBlend * 1.02;

        // Vertical pelvis bounce:
        //   Walk: highest at mid-stance (|cosL|=1), lowest at double-support (|sinL|=1)
        //   Run:  highest during aerial flight phase (|sinL|), lowest at stance compression (|cosL|)
        const walkBounce = Math.abs(cosL);
        const runBounce = Math.abs(sinL);
        const bouncePhase = walkBounce * (1 - runBlend) + runBounce * runBlend;
        targetPose.hipsY = rig.baseHipsY - (0.02 + runBlend * 0.04) * amp + bouncePhase * bounceAmp;

        // CORRECT pelvic twist: Left hip rotates forward (-Z, rotY < 0) when Left leg moves forward (sinL > 0)!
        targetPose.hipsRotY = -sinL * (0.1 + runBlend * 0.07) * amp;
        // Subtle lateral pelvic drop on swing side, balanced by opposite spine tilt
        targetPose.hipsRotZ = -cosL * 0.032 * amp;
        targetPose.spineRotZ = cosL * 0.028 * amp;

        // Forward athletic lean + counter-rotating upper chest (Right shoulder forward with Right arm!)
        targetPose.spineRotX = leanForward * 0.62;
        targetPose.chestRotX = leanForward * 0.38;
        targetPose.spineRotY = -targetPose.hipsRotY * 0.65;
        targetPose.chestRotY = -targetPose.hipsRotY * 1.15;
        targetPose.headRotX = -leanForward * 0.72;
        targetPose.headRotY = targetPose.hipsRotY * 0.2;

        if (isLeft || isRight) {
          // Lateral strafing: crisp side-step arc with lifted knee clearance (no floor drag or leg clipping)
          const s = isRight ? 1 : -1;
          const liftL = Math.max(0, cosL);
          const liftR = Math.max(0, cosR);
          targetPose.hipsY = rig.baseHipsY - 0.045 * amp + Math.max(liftL, liftR) * 0.038 * amp;
          targetPose.hipsRotZ = -s * 0.055 * amp;
          targetPose.spineRotZ = s * 0.04 * amp;
          targetPose.hipLZ = -0.06 - Math.max(0, sinL * s) * 0.3 * amp;
          targetPose.hipRZ = 0.06 + Math.max(0, sinR * s) * 0.3 * amp;
          targetPose.hipLX = liftL * 0.22 * amp;
          targetPose.hipRX = liftR * 0.22 * amp;
          targetPose.knLX = -(0.12 + liftL * 0.56 * amp);
          targetPose.knRX = -(0.12 + liftR * 0.56 * amp);
          targetPose.ftLX = -(targetPose.hipLX + targetPose.knLX) * 0.72;
          targetPose.ftRX = -(targetPose.hipRX + targetPose.knRX) * 0.72;
          targetPose.shLZ = -0.22 - liftL * 0.08;
          targetPose.shRZ = 0.22 + liftR * 0.08;
          targetPose.elLX = 0.56;
          targetPose.elRX = 0.56;
        } else {
          // Asymmetric hip flexion/extension
          targetPose.hipLX = sinL >= 0 ? sinL * hipFwdAmp : sinL * hipBackAmp;
          targetPose.hipRX = sinR >= 0 ? sinR * hipFwdAmp : sinR * hipBackAmp;

          // CORRECT knee bend: peaks during SWING recovery (cos > 0), soft shock absorb on STANCE (cos < 0, sin > 0)
          const swingL = Math.max(0, cosL);
          const swingR = Math.max(0, cosR);
          const stanceL = Math.max(0, -cosL) * Math.max(0, sinL);
          const stanceR = Math.max(0, -cosR) * Math.max(0, sinR);
          targetPose.knLX = -(swingL * kneeSwingMax + stanceL * kneeImpact + 0.05);
          targetPose.knRX = -(swingR * kneeSwingMax + stanceR * kneeImpact + 0.05);

          // Natural ankle roll: toes UP at heel-strike (sin > 0), flat at mid-stance, push OFF at toe-off (sin < 0)
          const ankleRollL = sinL * 0.16 * amp;
          const ankleRollR = sinR * 0.16 * amp;
          targetPose.ftLX = -(targetPose.hipLX + targetPose.knLX) * 0.78 + ankleRollL;
          targetPose.ftRX = -(targetPose.hipRX + targetPose.knRX) * 0.78 + ankleRollR;

          // Contralateral arm swing (Right arm forward when Left leg forward!)
          targetPose.shLX = -sinL * armSwingAmp + runBlend * 0.18 * amp;
          targetPose.shRX = -sinR * armSwingAmp + runBlend * 0.18 * amp;
          targetPose.shLZ = -0.11;
          targetPose.shRZ = 0.11;
          targetPose.elLX = baseElbow + Math.max(0, -sinL) * 0.36 * amp;
          targetPose.elRX = baseElbow + Math.max(0, -sinR) * 0.36 * amp;
        }
      }
      break;
    }

    case 'CrouchBlend': {
      const moving = speed > 0.05;
      const sinL = Math.sin(ph);
      const sinR = Math.sin(ph + Math.PI);
      const cosL = Math.cos(ph);
      const cosR = Math.cos(ph + Math.PI);
      const crouchAmp = moving ? Math.min(1, speed * 1.6) : 0;

      // Hips rise cleanly over mid-stance (|cosL|) during stealth crouch walk
      targetPose.hipsY = rig.baseHipsY - 0.3 + (moving ? Math.abs(cosL) * 0.032 : breath * 0.008);
      targetPose.hipsRotY = moving ? -sinL * 0.085 * crouchAmp : 0;
      targetPose.spineRotX = -0.32;
      targetPose.chestRotX = -0.14;
      targetPose.headRotX = 0.44;
      targetPose.chestRotY = moving ? sinL * 0.09 * crouchAmp : 0;

      // Lift knee during SWING (cos > 0), keep stance foot planted smoothly
      targetPose.hipLX = 0.7 + (moving ? sinL * 0.34 * crouchAmp : 0);
      targetPose.hipRX = 0.7 + (moving ? sinR * 0.34 * crouchAmp : 0);
      targetPose.knLX = -(1.18 + (moving ? Math.max(0, cosL) * 0.32 * crouchAmp : 0));
      targetPose.knRX = -(1.18 + (moving ? Math.max(0, cosR) * 0.32 * crouchAmp : 0));
      targetPose.ftLX = -(targetPose.hipLX + targetPose.knLX) * 0.94;
      targetPose.ftRX = -(targetPose.hipRX + targetPose.knRX) * 0.94;

      // Contralateral guarded arms
      targetPose.shLX = 0.36 + (moving ? -sinL * 0.24 * crouchAmp : 0);
      targetPose.shRX = 0.36 + (moving ? -sinR * 0.24 * crouchAmp : 0);
      targetPose.shLZ = -0.16;
      targetPose.shRZ = 0.16;
      targetPose.elLX = 0.88;
      targetPose.elRX = 0.88;
      break;
    }

    case 'Jump': {
      // Crisp athletic upward leap: strong high knee drive, trailing toe push-off, sweeping arms upward
      const launch = Math.sin(clamp(p / 0.8, 0, 1) * Math.PI * 0.72);
      targetPose.hipsY = rig.baseHipsY - 0.02 + launch * 0.08;
      targetPose.spineRotX = -0.2;
      targetPose.chestRotX = 0.08;
      targetPose.headRotX = 0.08;
      targetPose.clavLZ = -0.16;
      targetPose.clavRZ = 0.16;
      targetPose.shLX = 1.72 * launch + 0.58;
      targetPose.shRX = 1.2 * launch + 0.42;
      targetPose.shLZ = -0.22;
      targetPose.shRZ = 0.22;
      targetPose.elLX = 0.68;
      targetPose.elRX = 0.78;
      // Right knee driven high forward, left leg extended back off toes
      targetPose.hipLX = -0.34;
      targetPose.knLX = -0.34;
      targetPose.ftLX = -0.48;
      targetPose.hipRX = 1.08 * launch + 0.3;
      targetPose.knRX = -1.48 * launch - 0.28;
      targetPose.ftRX = -0.26;
      break;
    }

    case 'Fall': {
      const wave = Math.sin(t * 7.5) * 0.08;
      targetPose.hipsY = rig.baseHipsY - 0.02;
      targetPose.spineRotX = -0.14;
      targetPose.headRotX = -0.14;
      targetPose.clavLZ = -0.12;
      targetPose.clavRZ = 0.12;
      targetPose.shLX = 0.52 + wave;
      targetPose.shLZ = -0.78;
      targetPose.elLX = 0.8;
      targetPose.shRX = 0.52 - wave;
      targetPose.shRZ = 0.78;
      targetPose.elRX = 0.8;
      targetPose.hipLX = 0.52;
      targetPose.knLX = -0.88;
      targetPose.hipRX = 0.24;
      targetPose.knRX = -0.56;
      targetPose.ftLX = -0.18;
      targetPose.ftRX = -0.14;
      break;
    }

    case 'Land': {
      // Immediate impact absorption matching Fall knee bend, peaking quickly (~22%) then recovering smoothly
      const recoverT = clamp((p - 0.22) / 0.78, 0, 1);
      const absorb =
        p < 0.22
          ? 0.48 + 0.52 * Math.sin((p / 0.22) * Math.PI * 0.5)
          : Math.pow(Math.max(0, Math.cos(recoverT * Math.PI * 0.5)), 1.3);
      targetPose.hipsY = rig.baseHipsY - absorb * 0.36;
      targetPose.spineRotX = -absorb * 0.36;
      targetPose.headRotX = absorb * 0.3;
      targetPose.hipLX = absorb * 0.7;
      targetPose.hipRX = absorb * 0.7;
      targetPose.knLX = -absorb * 1.22;
      targetPose.knRX = -absorb * 1.22;
      targetPose.ftLX = absorb * 0.52;
      targetPose.ftRX = absorb * 0.52;
      targetPose.shLX = absorb * 0.54;
      targetPose.shRX = absorb * 0.54;
      targetPose.shLZ = -0.28;
      targetPose.shRZ = 0.28;
      targetPose.elLX = 0.72;
      targetPose.elRX = 0.72;
      break;
    }

    case 'Slide': {
      // Baseball slide: low hips, torso leaning back (+X), left leg extended forward, right tucked
      const hold = Math.sin(Math.min(1, p * 1.12) * Math.PI);
      targetPose.hipsY = rig.baseHipsY - hold * 0.68;
      targetPose.hipsRotX = hold * 0.72;
      targetPose.spineRotX = -hold * 0.28;
      targetPose.headRotX = -hold * 0.18;
      targetPose.hipLX = hold * 0.82;
      targetPose.knLX = -hold * 0.1;
      targetPose.ftLX = hold * 0.28;
      targetPose.hipRX = hold * 1.24;
      targetPose.knRX = -hold * 1.82;
      targetPose.ftRX = -hold * 0.12;
      targetPose.shLX = -hold * 0.36;
      targetPose.shLZ = -0.6;
      targetPose.elLX = 0.45;
      targetPose.shRX = hold * 0.42;
      targetPose.shRZ = 0.46;
      targetPose.elRX = 0.65;
      break;
    }

    case 'ClimbLedge': {
      const grab = Math.sin(Math.min(1, p * 1.2) * Math.PI);
      const lift = p;
      targetPose.hipsY = rig.baseHipsY - grab * 0.16;
      targetPose.spineRotX = -grab * 0.32;
      targetPose.headRotX = (1 - lift) * 0.3;
      targetPose.clavLZ = -0.22 * grab;
      targetPose.clavRZ = 0.22 * grab;
      targetPose.shLX = 2.4 * (1 - lift * 0.65);
      targetPose.shRX = 2.4 * (1 - lift * 0.65);
      targetPose.elLX = 0.32 + lift * 1.08;
      targetPose.elRX = 0.32 + lift * 1.08;
      targetPose.hipLX = grab * 1.08;
      targetPose.knLX = -grab * 1.48;
      targetPose.hipRX = grab * 0.42;
      targetPose.knRX = -grab * 0.8;
      break;
    }

    case 'GetUp': {
      const inv = 1 - p;
      targetPose.hipsY = rig.baseHipsY - inv * 0.82;
      targetPose.hipsRotX = inv * 1.48;
      targetPose.spineRotX = -Math.sin(p * Math.PI) * 0.56;
      targetPose.headRotX = -inv * 0.32;
      targetPose.hipLX = inv * 0.62;
      targetPose.knLX = -inv * 1.08;
      targetPose.ftLX = inv * 0.25;
      targetPose.hipRX = inv * 0.42;
      targetPose.knRX = -inv * 0.78;
      targetPose.ftRX = inv * 0.2;
      targetPose.shLX = inv * 0.92;
      targetPose.shRX = inv * 0.92;
      targetPose.elLX = 0.62;
      targetPose.elRX = 0.62;
      break;
    }

    case 'Interact': {
      const a = Math.sin(p * Math.PI);
      if (clip === 'pick_up') {
        targetPose.hipsY = rig.baseHipsY - a * 0.44;
        targetPose.spineRotX = -a * 0.54;
        targetPose.chestRotX = -a * 0.14;
        targetPose.headRotX = -a * 0.1;
        targetPose.hipLX = a * 0.86;
        targetPose.hipRX = a * 0.86;
        targetPose.knLX = -a * 1.4;
        targetPose.knRX = -a * 1.4;
        targetPose.ftLX = a * 0.52;
        targetPose.ftRX = a * 0.52;
        targetPose.shLX = a * 0.92;
        targetPose.shRX = a * 0.92;
        targetPose.elLX = 0.32;
        targetPose.elRX = 0.32;
      } else if (clip === 'lever_pull') {
        const yank = p < 0.48 ? p / 0.48 : 1 - (p - 0.48) / 0.52;
        targetPose.spineRotX = -0.08 + yank * 0.22;
        // Reaching right arm forward (+Y) then pulling right shoulder backward (-Y)
        targetPose.chestRotY = 0.2 - yank * 0.34;
        targetPose.clavRY = 0.12 - yank * 0.22;
        targetPose.shRX = 1.4 - yank * 0.55;
        targetPose.elRX = 0.22 + yank * 0.9;
        targetPose.shLX = 0.32;
        targetPose.elLX = 0.68;
        targetPose.hipLX = 0.28;
        targetPose.knLX = -0.22;
        targetPose.hipRX = -0.22;
        targetPose.knRX = -0.14;
      } else if (clip === 'open_door') {
        targetPose.spineRotX = -a * 0.08;
        targetPose.chestRotY = a * 0.26;
        targetPose.clavRY = a * 0.14;
        targetPose.shRX = a * 1.28;
        targetPose.shRY = -a * 0.18;
        targetPose.elRX = 0.24 + a * 0.42;
        targetPose.shLX = 0.2;
        targetPose.elLX = 0.44;
      } else {
        targetPose.spineRotX = -a * 0.15;
        targetPose.chestRotY = a * 0.22;
        targetPose.clavRY = a * 0.14;
        targetPose.shRX = a * 1.38;
        targetPose.elRX = 0.16;
        targetPose.shLX = 0.14;
        targetPose.elLX = 0.46;
      }
      break;
    }

    case 'Attack': {
      // CORRECT boxing jab/cross torque:
      //   Left punch (isLeft, s=-1)  => LEFT shoulder rotates FORWARD (-Z => rotY < 0, s * torque)!
      //   Right punch (!isLeft, s=+1)=> RIGHT shoulder rotates FORWARD (-Z => rotY > 0, s * torque)!
      const punchCurve = Math.pow(Math.sin(p * Math.PI), 0.72);
      const isLeft = clip === 'punch_l';
      const s = isLeft ? -1 : 1;

      targetPose.hipsY = rig.baseHipsY - 0.08;
      targetPose.hipsRotY = s * punchCurve * 0.24;
      targetPose.spineRotY = s * punchCurve * 0.28;
      targetPose.chestRotY = s * punchCurve * 0.38;
      targetPose.spineRotX = -0.14 - punchCurve * 0.14;
      targetPose.headRotY = -s * punchCurve * 0.3;

      targetPose.hipLX = isLeft ? -0.24 : 0.34;
      targetPose.knLX = -0.32;
      targetPose.hipRX = isLeft ? 0.34 : -0.24;
      targetPose.knRX = -0.32;
      targetPose.ftLX = 0.12;
      targetPose.ftRX = 0.12;

      if (isLeft) {
        targetPose.clavLY = -punchCurve * 0.28; // LEFT clavicle drives FORWARD (-Z)
        targetPose.shLX = 1.56 * punchCurve + 0.3;
        targetPose.elLX = (1 - punchCurve) * 1.42 + 0.08;
        // Right guard tight beside chin
        targetPose.shRX = 1.02;
        targetPose.shRZ = -0.16;
        targetPose.elRX = 1.58;
      } else {
        targetPose.clavRY = punchCurve * 0.28; // RIGHT clavicle drives FORWARD (-Z)
        targetPose.shRX = 1.56 * punchCurve + 0.3;
        targetPose.elRX = (1 - punchCurve) * 1.42 + 0.08;
        // Left guard tight beside chin
        targetPose.shLX = 1.02;
        targetPose.shLZ = 0.16;
        targetPose.elLX = 1.58;
      }
      break;
    }

    case 'Block': {
      targetPose.hipsY = rig.baseHipsY - 0.14;
      targetPose.spineRotX = -0.18;
      targetPose.headRotX = 0.12;
      targetPose.hipLX = 0.3;
      targetPose.knLX = -0.44;
      targetPose.hipRX = -0.22;
      targetPose.knRX = -0.36;
      targetPose.shLX = 1.06;
      targetPose.shLZ = 0.22;
      targetPose.elLX = 1.58;
      targetPose.shRX = 1.06;
      targetPose.shRZ = -0.22;
      targetPose.elRX = 1.58;
      break;
    }

    case 'HitReact': {
      const hit = Math.sin(p * Math.PI);
      targetPose.hipsZ = hit * 0.16;
      targetPose.spineRotX = hit * 0.4;
      targetPose.chestRotX = hit * 0.22;
      targetPose.headRotX = hit * 0.3;
      targetPose.shLX = -hit * 0.34;
      targetPose.shLZ = -0.66;
      targetPose.elLX = 0.85;
      targetPose.shRX = -hit * 0.34;
      targetPose.shRZ = 0.66;
      targetPose.elRX = 0.85;
      targetPose.hipLX = hit * 0.18;
      targetPose.knLX = -hit * 0.26;
      break;
    }

    case 'Knockdown': {
      const k = Math.min(1, p * 1.45);
      const ease = 1 - Math.pow(1 - k, 3);
      targetPose.hipsY = rig.baseHipsY - ease * 0.83;
      targetPose.hipsRotX = ease * 1.54;
      targetPose.spineRotX = -ease * 0.06;
      targetPose.headRotX = -ease * 0.22;
      targetPose.shLX = -ease * 0.2;
      targetPose.shLZ = -0.82 * ease;
      targetPose.elLX = 0.45;
      targetPose.shRX = -ease * 0.18;
      targetPose.shRZ = 0.84 * ease;
      targetPose.elRX = 0.5;
      targetPose.hipLX = ease * 0.46;
      targetPose.knLX = -ease * 0.7;
      targetPose.ftLX = ease * 0.24;
      targetPose.hipRX = ease * 0.22;
      targetPose.knRX = -ease * 0.28;
      targetPose.ftRX = ease * 0.06;
      break;
    }

    case 'Death': {
      const d = Math.min(1, p * 1.3);
      const ease = 1 - Math.pow(1 - d, 3);
      targetPose.hipsY = rig.baseHipsY - ease * 0.84;
      targetPose.hipsRotX = ease * 1.55;
      targetPose.hipsRotZ = ease * 0.12;
      targetPose.headRotY = ease * 0.42;
      targetPose.shLX = -ease * 0.15;
      targetPose.shLZ = -0.95 * ease;
      targetPose.elLX = 0.35;
      targetPose.shRX = ease * 0.12;
      targetPose.shRZ = 1.05 * ease;
      targetPose.elRX = 0.38;
      targetPose.hipLX = 0.22 * ease;
      targetPose.knLX = -0.26 * ease;
      targetPose.ftLX = 0.08 * ease;
      targetPose.hipRX = 0.14 * ease;
      targetPose.knRX = -0.18 * ease;
      targetPose.ftRX = 0.06 * ease;
      break;
    }
  }

  // Carrying crate hugs forearms forward cleanly around crate sides
  if (state.cubePickedUp && state.activeState !== 'Death' && state.activeState !== 'Knockdown') {
    targetPose.shLX = 0.76;
    targetPose.shRX = 0.76;
    targetPose.shLZ = -0.06;
    targetPose.shRZ = 0.06;
    targetPose.elLX = 0.94;
    targetPose.elRX = 0.94;
  }

  // Hard anatomical joint clamps: knees never hyper-extend forward, elbows never bend backward
  targetPose.knLX = Math.min(0, targetPose.knLX);
  targetPose.knRX = Math.min(0, targetPose.knRX);
  targetPose.elLX = Math.max(0, targetPose.elLX);
  targetPose.elRX = Math.max(0, targetPose.elRX);

  // Fast snappy blend for explosive states (Jump/Land/Attack/HitReact/Slide), fluid for locomotion
  const lam =
    state.activeState === 'Attack' ||
    state.activeState === 'HitReact' ||
    state.activeState === 'Jump' ||
    state.activeState === 'Land' ||
    state.activeState === 'Slide'
      ? 26
      : 16;
  const k = 1 - Math.exp(-lam * dt);
  const prevRawHipsY = _rawHipsYMap.get(rig) ?? rig.baseHipsY;
  const nextRawHipsY = dampVal(prevRawHipsY, targetPose.hipsY, k);
  _rawHipsYMap.set(rig, nextRawHipsY);

  rig.hips.position.y = nextRawHipsY;
  rig.hips.position.z = dampVal(rig.hips.position.z, targetPose.hipsZ, k);
  rig.hips.rotation.x = dampVal(rig.hips.rotation.x, targetPose.hipsRotX, k);
  rig.hips.rotation.y = dampVal(rig.hips.rotation.y, targetPose.hipsRotY, k);
  rig.hips.rotation.z = dampVal(rig.hips.rotation.z, targetPose.hipsRotZ, k);

  rig.spine.rotation.x = dampVal(rig.spine.rotation.x, targetPose.spineRotX, k);
  rig.spine.rotation.y = dampVal(rig.spine.rotation.y, targetPose.spineRotY, k);
  rig.spine.rotation.z = dampVal(rig.spine.rotation.z, targetPose.spineRotZ, k);
  rig.chest.rotation.x = dampVal(rig.chest.rotation.x, targetPose.chestRotX, k);
  rig.chest.rotation.y = dampVal(rig.chest.rotation.y, targetPose.chestRotY, k);
  rig.head.rotation.x = dampVal(rig.head.rotation.x, targetPose.headRotX, k);
  rig.head.rotation.y = dampVal(rig.head.rotation.y, targetPose.headRotY, k);

  rig.clavicleL.rotation.z = dampVal(rig.clavicleL.rotation.z, targetPose.clavLZ, k);
  rig.clavicleL.rotation.y = dampVal(rig.clavicleL.rotation.y, targetPose.clavLY, k);
  rig.clavicleR.rotation.z = dampVal(rig.clavicleR.rotation.z, targetPose.clavRZ, k);
  rig.clavicleR.rotation.y = dampVal(rig.clavicleR.rotation.y, targetPose.clavRY, k);

  rig.shoulderL.rotation.x = dampVal(rig.shoulderL.rotation.x, targetPose.shLX, k);
  rig.shoulderL.rotation.y = dampVal(rig.shoulderL.rotation.y, targetPose.shLY, k);
  rig.shoulderL.rotation.z = dampVal(rig.shoulderL.rotation.z, targetPose.shLZ, k);
  rig.elbowL.rotation.x = dampVal(rig.elbowL.rotation.x, targetPose.elLX, k);

  rig.shoulderR.rotation.x = dampVal(rig.shoulderR.rotation.x, targetPose.shRX, k);
  rig.shoulderR.rotation.y = dampVal(rig.shoulderR.rotation.y, targetPose.shRY, k);
  rig.shoulderR.rotation.z = dampVal(rig.shoulderR.rotation.z, targetPose.shRZ, k);
  rig.elbowR.rotation.x = dampVal(rig.elbowR.rotation.x, targetPose.elRX, k);

  rig.hipL.rotation.x = dampVal(rig.hipL.rotation.x, targetPose.hipLX, k);
  rig.hipL.rotation.z = dampVal(rig.hipL.rotation.z, targetPose.hipLZ, k);
  rig.kneeL.rotation.x = dampVal(rig.kneeL.rotation.x, targetPose.knLX, k);
  rig.footL.rotation.x = dampVal(rig.footL.rotation.x, targetPose.ftLX, k);

  rig.hipR.rotation.x = dampVal(rig.hipR.rotation.x, targetPose.hipRX, k);
  rig.hipR.rotation.z = dampVal(rig.hipR.rotation.z, targetPose.hipRZ, k);
  rig.kneeR.rotation.x = dampVal(rig.kneeR.rotation.x, targetPose.knRX, k);
  rig.footR.rotation.x = dampVal(rig.footR.rotation.x, targetPose.ftRX, k);

  // Procedural FK foot-to-ground locking (eliminates floating & floor penetration)
  if (state.isGrounded) {
    const floorLockState =
      state.activeState === 'Locomotion' ||
      state.activeState === 'CrouchBlend' ||
      state.activeState === 'Land' ||
      state.activeState === 'Interact' ||
      state.activeState === 'Attack' ||
      state.activeState === 'Block' ||
      state.activeState === 'HitReact';
    const slideLock = state.activeState === 'Slide';

    if (floorLockState || slideLock) {
      rig.root.updateMatrixWorld(true);
      const rootY = rig.root.position.y;
      let lowestY = Infinity;

      _solePt.set(0, SOLE_LOCAL_Y, HEEL_LOCAL_Z);
      rig.footL.localToWorld(_solePt);
      if (_solePt.y - rootY < lowestY) lowestY = _solePt.y - rootY;

      _solePt.set(0, SOLE_LOCAL_Y, TOE_LOCAL_Z);
      rig.footL.localToWorld(_solePt);
      if (_solePt.y - rootY < lowestY) lowestY = _solePt.y - rootY;

      _solePt.set(0, SOLE_LOCAL_Y, HEEL_LOCAL_Z);
      rig.footR.localToWorld(_solePt);
      if (_solePt.y - rootY < lowestY) lowestY = _solePt.y - rootY;

      _solePt.set(0, SOLE_LOCAL_Y, TOE_LOCAL_Z);
      rig.footR.localToWorld(_solePt);
      if (_solePt.y - rootY < lowestY) lowestY = _solePt.y - rootY;

      if (floorLockState && Number.isFinite(lowestY)) {
        rig.hips.position.y -= clamp(lowestY, -0.35, 0.35);
      } else if (slideLock && lowestY < 0 && Number.isFinite(lowestY)) {
        rig.hips.position.y -= clamp(lowestY, -0.14, 0);
      }
    }
  }
}
