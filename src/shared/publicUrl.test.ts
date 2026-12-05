import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPlayerJoinUrl, resolvePublicJoinBaseUrl } from './publicUrl';

test('uses configured PUBLIC_URL and builds /join?room=CODE route', () => {
  const res = resolvePublicJoinBaseUrl({
    configuredPublicUrl: 'https://race.lehoi.vn/',
    requestProto: 'http',
    requestHost: 'localhost:3000',
  });
  assert.equal(res.ok, true);
  assert.equal(res.source, 'env_public_url');
  assert.equal(res.publicUrl, 'https://race.lehoi.vn');
  assert.equal(
    buildPlayerJoinUrl(res.publicUrl, 'VN8K'),
    'https://race.lehoi.vn/join?room=VN8K',
  );
});

test('never encodes AI Studio preview URL, localhost, or internal hostnames', () => {
  const preview = resolvePublicJoinBaseUrl({
    requestProto: 'https',
    requestHost: 'ais-dev-abc123.asia-east1.run.app',
  });
  assert.equal(preview.ok, false);
  assert.equal(preview.publicUrl, '');

  const sharedPreview = resolvePublicJoinBaseUrl({
    requestProto: 'https',
    requestHost: 'ais-pre-abc123.asia-east1.run.app',
  });
  assert.equal(sharedPreview.ok, false);
  assert.equal(sharedPreview.publicUrl, '');

  const local = resolvePublicJoinBaseUrl({
    requestProto: 'http',
    requestHost: 'localhost:3000',
  });
  assert.equal(local.ok, false);
  assert.equal(local.publicUrl, '');

  const internal = resolvePublicJoinBaseUrl({
    requestProto: 'http',
    requestHost: 'race-app.internal:3000',
  });
  assert.equal(internal.ok, false);
  assert.equal(internal.publicUrl, '');

  const configuredLocalhost = resolvePublicJoinBaseUrl({
    configuredPublicUrl: 'http://localhost:3000',
  });
  assert.equal(configuredLocalhost.ok, false);

  const configuredPreview = resolvePublicJoinBaseUrl({
    configuredPublicUrl: 'https://ais-dev-xyz.asia-east1.run.app',
  });
  assert.equal(configuredPreview.ok, false);
});

test('allows real public domain from reverse proxy Host header when PUBLIC_URL is unset', () => {
  const res = resolvePublicJoinBaseUrl({
    requestProto: 'https',
    requestHost: 'duakeo.lehoiviet.vn',
  });
  assert.equal(res.ok, true);
  assert.equal(res.source, 'request_host');
  assert.equal(
    buildPlayerJoinUrl(res.publicUrl, 'TET9'),
    'https://duakeo.lehoiviet.vn/join?room=TET9',
  );
});
