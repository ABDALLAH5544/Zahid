import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createSignedMediaToken,
  detectMimeFromBytes,
  hashPassword,
  resolveSafeChildPath,
  sanitizeFilename,
  sanitizeSvgSnippet,
  verifyPassword,
  verifySignedMediaToken,
} from './security';

test('scrypt password hashing and timing-safe verification', () => {
  const hash = hashPassword('ZahidStrong#2026');
  assert.ok(hash.includes(':'));
  assert.equal(verifyPassword('ZahidStrong#2026', hash), true);
  assert.equal(verifyPassword('WrongPassword', hash), false);
});

test('signed media token validates and rejects tampering or expiration', () => {
  const mediaId = '550e8400-e29b-41d4-a716-446655440000';
  const { sig, exp } = createSignedMediaToken(mediaId, 60);
  assert.equal(verifySignedMediaToken(mediaId, String(exp), sig), true);
  assert.equal(verifySignedMediaToken('other-id', String(exp), sig), false);
  assert.equal(verifySignedMediaToken(mediaId, String(exp - 10000), sig), false);
  assert.equal(verifySignedMediaToken(mediaId, String(exp), sig + 'x'), false);
});

test('magic-byte MIME sniffing identifies real formats and blocks disguised executables', () => {
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
  assert.equal(detectMimeFromBytes(png, 'image/jpeg', 'fake.jpg'), 'image/png');

  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
  assert.equal(detectMimeFromBytes(jpeg, 'application/octet-stream', 'photo.bin'), 'image/jpeg');

  const pdf = Buffer.from('%PDF-1.7 sample');
  assert.equal(detectMimeFromBytes(pdf, 'application/pdf', 'doc.pdf'), 'application/pdf');

  const binaryExe = Buffer.from([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00]);
  assert.equal(detectMimeFromBytes(binaryExe, 'image/png', 'virus.png'), null);
});

test('path traversal confinement blocks escaping upload root', () => {
  assert.equal(resolveSafeChildPath('/tmp/uploads', '../secret.env'), null);
  assert.ok(resolveSafeChildPath('/tmp/uploads', 'abc-123')?.startsWith('/tmp/uploads/'));
});

test('filename and svg sanitization', () => {
  assert.equal(sanitizeFilename('../../etc/passwd'), 'passwd');
  assert.equal(sanitizeSvgSnippet('<svg><script>alert(1)</script></svg>'), false);
  assert.equal(sanitizeSvgSnippet('<svg><circle cx="5" cy="5" r="4"/></svg>'), true);
});
