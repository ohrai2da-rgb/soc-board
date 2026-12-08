// 공식 fixture 9개를 공개 계약의 재생 순서대로 돌려 기대 상태와 비교한다.
// 실행: node --test tests/
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const T04 = require('../public/t04-core.js');

const dir = path.join(__dirname, '..', 'public', 'official-fixtures', 'fixtures');
const fx = {};
for (const [id, file] of Object.entries(T04.FIXTURE_FILES)) fx[id] = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'));
const fast = { timeScale: 0.01 };

async function run(ids, opts = fast) {
  let st = T04.emptyState();
  const trail = [];
  for (const id of ids) { st = await T04.runFixture(st, fx[id], opts); trail.push(T04.clone(st)); }
  return { st, trail };
}

test('정상·일별 저장: D1-A → D1-B → D2 (C20, C21, C24 계산 경로)', async () => {
  const { trail } = await run(T04.SEQUENCES.success);
  for (const [i, id] of T04.SEQUENCES.success.entries()) {
    const r = T04.checkExpected(trail[i], fx[id].expected);
    assert.ok(r.ok, id + ' ' + r.problems.join(', '));
  }
  assert.strictEqual(trail[0].daily_readings[0].record_id, trail[1].daily_readings[0].record_id, 'D1-B는 D1-A와 같은 record ID');
  assert.strictEqual(trail[2].last_comparison.signed, 15);
});

test('같은 날 세 번 성공해도 행은 1건 (C20)', async () => {
  const { st } = await run(T04.SEQUENCES.same_day_three);
  assert.strictEqual(st.daily_readings.length, 1);
  assert.strictEqual(st.daily_readings[0].normalized_value, 105);
});

for (const fid of T04.SEQUENCES.failures) {
  test(`실패 ${fid}: 105·1행 유지, stale/정확한 error_code (C12~C18)`, async () => {
    const { st } = await run([...T04.SEQUENCES.baseline, fid]);
    const r = T04.checkExpected(st, fx[fid].expected);
    assert.ok(r.ok, r.problems.join(', '));
    assert.strictEqual(T04.lastGood(st).normalized_value, 105);
    assert.strictEqual(st.daily_readings.length, 1);
  });
}

test('429 재시도 안내 시간이 기록된다', async () => {
  const { st } = await run([...T04.SEQUENCES.baseline, 'T04-RATE-429']);
  assert.strictEqual(st.last_run.retry_after_seconds, 60);
});

test('복구: TIMEOUT 뒤 RECOVER-D2 → fresh/none, 2행, 2026-08-25 신규 1건, 120 (C19)', async () => {
  const { trail } = await run(T04.SEQUENCES.recovery);
  const before = trail[2], after = trail[3];
  assert.deepStrictEqual(before.status, { freshness: 'stale', error_code: 'timeout' });
  assert.strictEqual(before.daily_readings.length, 1);
  assert.strictEqual(T04.lastGood(before).normalized_value, 105);
  assert.strictEqual(T04.lastGood(before).record_date, '2026-08-24');
  assert.deepStrictEqual(after.status, { freshness: 'fresh', error_code: 'none' });
  assert.strictEqual(after.daily_readings.length, 2);
  const added = after.daily_readings.filter((r) => !before.daily_readings.some((b) => b.record_id === r.record_id));
  assert.strictEqual(added.length, 1);
  assert.strictEqual(added[0].record_date, '2026-08-25');
  assert.strictEqual(added[0].normalized_value, 120);
});

test('TIMEOUT은 실제 시간으로도 deadline(1.5초)에서 끊긴다', async () => {
  const t0 = Date.now();
  const r = await T04.replayTransport(fx['T04-TIMEOUT']);
  const ms = Date.now() - t0;
  assert.strictEqual(r.transport.mode, 'timeout');
  assert.ok(ms >= 1450 && ms < 2500, 'waited ' + ms);
});

test('실제 Cloudflare 응답 정규화는 같은 검증 함수를 통과한다', () => {
  const raw = { page: { updated_at: '2026-12-08T23:57:36.000+09:00' }, incidents: [{ id: 'x', status: 'investigating' }] };
  const r = T04.normalizeCloudflare(raw, '2026-12-08T15:00:50.000Z');
  assert.strictEqual(r.normalized_value, 1);
  assert.strictEqual(r.unit, '건');
  assert.strictEqual(r.record_date, '2026-12-09');
  assert.throws(() => T04.normalizeCloudflare({ page: raw.page, incidents: '1' }, '2026-12-08T15:00:50.000Z'));
});

test('공식 fixture 원본은 바뀌지 않았다 (manifest SHA-256)', () => {
  const crypto = require('node:crypto');
  const base = path.join(__dirname, '..', 'public', 'official-fixtures');
  const m = JSON.parse(fs.readFileSync(path.join(base, 'asset-manifest.json'), 'utf8'));
  for (const f of m.files) {
    const b = fs.readFileSync(path.join(base, f.path));
    assert.strictEqual(crypto.createHash('sha256').update(b).digest('hex'), f.sha256, f.path);
  }
});
