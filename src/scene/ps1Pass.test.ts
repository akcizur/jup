import test from 'node:test';
import assert from 'node:assert/strict';
import { computePs1TargetSize } from './ps1Pass';

test('PS1 render target preserves portrait, landscape, and ultrawide viewport aspect ratios', () => {
  const viewports = [
    [390, 844],  // mobile portrait
    [844, 390],  // mobile landscape
    [1920, 1080],
    [3440, 1440], // ultrawide
    [1280, 1024],
  ];

  for (const [width, height] of viewports) {
    const target = computePs1TargetSize(width, height);
    const expectedAspect = width / height;
    const actualAspect = target.targetW / target.targetH;
    assert.ok(
      Math.abs(actualAspect - expectedAspect) < 0.002,
      `aspect mismatch for ${width}x${height}: expected ${expectedAspect}, got ${actualAspect}`
    );
    assert.ok(target.targetW > 0 && target.targetH >= 420 && target.targetH <= 720);
  }
});

test('PS1 render target handles empty and invalid viewport sizes safely', () => {
  const zero = computePs1TargetSize(0, 0);
  assert.deepEqual(zero, { targetW: 420, targetH: 420 });

  const portrait = computePs1TargetSize(320, 900);
  assert.ok(portrait.targetW < 320, 'portrait render target must not be forced to landscape width');
});
