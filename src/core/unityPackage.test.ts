import test from 'node:test';
import assert from 'node:assert/strict';
import { generateUnityPackageFiles, normalizeUnityPackageName, normalizeUnityPackageVersion } from './unityPackage';
import { DEFAULT_CONFIG } from './types';

test('generateUnityPackageFiles creates all expected runtime, editor, and metadata files', () => {
  const files = generateUnityPackageFiles(DEFAULT_CONFIG);
  const paths = files.map((f) => f.path);

  assert.ok(paths.includes('Runtime/Scripts/MovementController.cs'));
  assert.ok(paths.includes('Runtime/Scripts/GroundDetector.cs'));
  assert.ok(paths.includes('Runtime/Scripts/InteractionSystem.cs'));
  assert.ok(paths.includes('Runtime/Scripts/InteractableTrigger.cs'));
  assert.ok(paths.includes('Runtime/Scripts/CameraFollow.cs'));
  assert.ok(paths.includes('Runtime/Scripts/AnimationEventRelay.cs'));
  assert.ok(paths.includes('Editor/MovementControllerEditor.cs'));
  assert.ok(paths.includes('Editor/AnimationSetupWizard.cs'));
  assert.ok(paths.includes('Runtime/Animator/HumanoidLocomotion.yaml'));
  assert.ok(paths.includes('package.json'));
  assert.ok(paths.includes('Documentation/README.md'));
  assert.ok(paths.includes('Runtime/Scripts/CameraTransitionController.cs'));
  assert.ok(paths.includes('Runtime/Scripts/UrpMotionBlurAdapter.cs'));
  assert.ok(paths.includes('Tests/Editor/CameraTransitionTests.cs'));

  const adapter = files.find((f) => f.name === 'UrpMotionBlurAdapter.cs');
  assert.ok(adapter?.content.includes('volume.profile == null'));
  assert.ok(adapter?.content.includes('enabled = false;'));
});

test('generateUnityPackageFiles injects custom config values into C# and package.json', () => {
  const custom = {
    ...DEFAULT_CONFIG,
    runSpeed: 7.5,
    jumpHeight: 2.25,
    applyRootMotion: false,
    packageName: 'com.acme.locomotion',
    authorName: 'Acme Games',
  };
  const files = generateUnityPackageFiles(custom);

  const mc = files.find((f) => f.name === 'MovementController.cs')!;
  assert.ok(mc.content.includes('public float runSpeed = 7.5f;'));
  assert.ok(mc.content.includes('public float jumpHeight = 2.25f;'));
  assert.ok(mc.content.includes('public bool useRootMotion = false;'));

  const pkg = JSON.parse(files.find((f) => f.name === 'package.json')!.content);
  assert.equal(pkg.name, 'com.acme.locomotion');
  assert.equal(pkg.author.name, 'Acme Games');
});

test('Unity package metadata uses safe UPM package ids and semantic versions', () => {
  assert.equal(normalizeUnityPackageName('COM.Acme.Locomotion'), 'com.acme.locomotion');
  assert.equal(normalizeUnityPackageName('com.acme movement'), 'com.acme-movement');
  assert.equal(normalizeUnityPackageName('../bad/package'), 'com.yourstudio.movementanimsetclone');
  assert.equal(normalizeUnityPackageName('single'), 'com.yourstudio.movementanimsetclone');

  assert.equal(normalizeUnityPackageVersion('1.2.3'), '1.2.3');
  assert.equal(normalizeUnityPackageVersion('2.0.0-beta.1'), '2.0.0-beta.1');
  assert.equal(normalizeUnityPackageVersion('latest'), '1.0.0');

  const files = generateUnityPackageFiles({
    ...DEFAULT_CONFIG,
    packageName: '../bad/package',
    packageVersion: 'latest',
  });
  const manifest = JSON.parse(files.find((f) => f.name === 'package.json')!.content);
  assert.equal(manifest.name, 'com.yourstudio.movementanimsetclone');
  assert.equal(manifest.version, '1.0.0');
  assert.ok(
    files.find((f) => f.name === 'README.md')?.content.includes(
      'Packages/com.yourstudio.movementanimsetclone/'
    )
  );
});
