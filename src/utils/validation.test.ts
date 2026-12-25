import test from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluatePasswordStrength,
  formatDuration,
  formatFileSize,
  isSafeMediaUrl,
  validateUsername,
} from './validation';

test('validateUsername enforces length and character rules', () => {
  assert.deepEqual(validateUsername('zahid_dev'), { valid: true });
  assert.deepEqual(validateUsername('ab'), { valid: false, reason: 'length' });
  assert.deepEqual(validateUsername('bad name!'), { valid: false, reason: 'chars' });
});

test('evaluatePasswordStrength scores weak, fair, and strong passwords', () => {
  assert.equal(evaluatePasswordStrength('abc').level, 'weak');
  assert.equal(evaluatePasswordStrength('abcdefgh').level, 'weak');
  assert.equal(evaluatePasswordStrength('Abcdefgh123').level, 'fair');
  assert.equal(evaluatePasswordStrength('StrongPass!2026').level, 'strong');
});

test('isSafeMediaUrl blocks javascript and data URIs', () => {
  assert.equal(isSafeMediaUrl('/api/media/123?sig=abc'), true);
  assert.equal(isSafeMediaUrl('https://example.com/a.png'), true);
  assert.equal(isSafeMediaUrl('javascript:alert(1)'), false);
  assert.equal(isSafeMediaUrl('data:text/html,<script>'), false);
});

test('formatFileSize and formatDuration', () => {
  assert.equal(formatFileSize(512), '512 B');
  assert.equal(formatFileSize(2048), '2.0 KB');
  assert.equal(formatFileSize(5 * 1024 * 1024), '5.0 MB');
  assert.equal(formatDuration(0), '0:00');
  assert.equal(formatDuration(125), '2:05');
});
