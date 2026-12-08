// 서버 함수 시험: 외부 원천과 저장소를 가짜(fetch 대체)로 바꿔 저장 규칙을 확인한다.
'use strict';
const test = require('node:test');
const assert = require('node:assert');

process.env.BLOB_READ_WRITE_TOKEN = 'vercel_blob_rw_TESTSTORE_fakesecret';
const blobs = new Map();
let upstream = { status: 200, body: { page: { updated_at: '2026-12-10T01:00:00.000Z' }, incidents: [{ id: 'a', status: 'investigating' }] } };
let now = Date.parse('2026-12-10T03:00:00.000Z');
const realNow = Date.now;
Date.now = () => now;
const RealDate = Date;
global.Date = class extends RealDate { constructor(...a) { super(...(a.length ? a : [now])); } static now() { return now; } };

global.fetch = async (url, opts = {}) => {
  const u = new URL(url);
  const json = (status, body, headers = {}) => ({ ok: status >= 200 && status < 300, status, headers: { get: (k) => headers[k] ?? null }, json: async () => body });
  if (u.hostname === 'www.cloudflarestatus.com') {
    if (upstream.throw) { const e = new Error('x'); e.name = upstream.throw; throw e; }
    return json(upstream.status, upstream.body, upstream.headers || {});
  }
  if (u.hostname.endsWith('.private.blob.vercel-storage.com')) {
    assert.strictEqual(opts.headers.authorization, 'Bearer ' + process.env.BLOB_READ_WRITE_TOKEN);
    const p = u.pathname.slice(1);
    return blobs.has(p) ? json(200, JSON.parse(blobs.get(p))) : json(404, null);
  }
  if (u.hostname === 'vercel.com' && opts.method === 'PUT') {
    blobs.set(u.searchParams.get('pathname'), opts.body);
    return json(200, {});
  }
  throw new Error('unexpected ' + url);
};

const live = require('../api/live.js');
const records = require('../api/records.js');

function call(handler, { method = 'GET', query = {}, body } = {}) {
  return new Promise((resolve) => {
    const res = { code: 200, headers: {}, setHeader(k, v) { this.headers[k] = v; }, status(c) { this.code = c; return this; }, json(b) { resolve({ code: this.code, body: JSON.parse(JSON.stringify(b)) }); } };
    handler({ method, query, body }, res);
  });
}

const legacy = [
  { day: '2026-12-08', value: 1, sourceTime: '2026-12-08T14:57:36.000Z', fetched: '2026-12-08T14:40:00.000Z', raw: { page: { updated_at: '2026-12-08T14:57:36.000Z' }, incidents: [{ id: 'i1', status: 'monitoring' }] } },
  { day: '2026-12-09', value: 1, sourceTime: '2026-12-08T14:57:36.000Z', fetched: '2026-12-08T15:00:50.000Z', raw: { page: { updated_at: '2026-12-08T14:57:36.000Z' }, incidents: [{ id: 'i1', status: 'monitoring' }] } }
];

test('보존 날짜(12-09)에는 실시간 조회가 저장하지 않는다', async () => {
  now = Date.parse('2026-12-09T03:00:00.000Z');
  const r = await call(live, { method: 'POST' });
  assert.strictEqual(r.body.status.freshness, 'fresh');
  assert.strictEqual(r.body.persisted.written, false);
  assert.strictEqual(r.body.persisted.reason, 'reserved_date_preserved');
  assert.strictEqual(blobs.size, 0);
});

test('브라우저 원본 2건을 값 변경 없이 잠금 저장, 조작된 행은 거부', async () => {
  const fake = Object.assign({}, legacy[0], { value: 7 });
  let r = await call(records, { method: 'POST', body: { action: 'import-legacy', rows: [fake] } });
  assert.strictEqual(r.body.results[0].result, 'rejected');
  r = await call(records, { method: 'POST', body: { action: 'import-legacy', rows: legacy } });
  assert.deepStrictEqual(r.body.results.map((x) => x.result), ['stored_locked', 'stored_locked']);
  assert.deepStrictEqual(r.body.rows.map((x) => [x.record_date, x.normalized_value, x.locked]), [['2026-12-08', 1, true], ['2026-12-09', 1, true]]);
  const row = JSON.parse(blobs.get('t04/live/cloudflare-unresolved-incidents/2026-12-09.json'));
  assert.deepStrictEqual(row.original_row, legacy[1]);
  r = await call(records, { method: 'POST', body: { action: 'import-legacy', rows: [Object.assign({}, legacy[1], { value: 2, raw: { page: legacy[1].raw.page, incidents: [{ id: 'a', status: 'x' }, { id: 'b', status: 'x' }] } })] } });
  assert.strictEqual(r.body.results[0].result, 'already_stored_unchanged');
  assert.strictEqual(JSON.parse(blobs.get('t04/live/cloudflare-unresolved-incidents/2026-12-09.json')).normalized_value, 1);
});

test('다음 날짜(12-10) 성공 → 새 행 1건, 같은 날 재조회 → 같은 행 갱신', async () => {
  now = Date.parse('2026-12-10T03:00:00.000Z');
  let r = await call(live, { method: 'POST' });
  assert.strictEqual(r.body.persisted.reason, 'new_day_created');
  assert.strictEqual(r.body.rows.length, 3);
  assert.strictEqual(r.body.comparison.signed, 0);
  now += 20 * 60 * 1000;
  upstream.body = { page: { updated_at: '2026-12-10T03:10:00.000Z' }, incidents: [] };
  r = await call(live, { method: 'POST' });
  assert.strictEqual(r.body.persisted.reason, 'same_day_updated');
  assert.strictEqual(r.body.rows.length, 3);
  const row = r.body.rows.find((x) => x.record_date === '2026-12-10');
  assert.strictEqual(row.normalized_value, 0);
  assert.strictEqual(row.record_id, 'live-cloudflare-unresolved-incidents-2026-12-10');
  assert.strictEqual(r.body.comparison.signed, -1);
  assert.strictEqual(r.body.reading.normalized_value, r.body.raw.incidents.length);
});

test('실패 응답은 저장값을 지우지 않고 stale + 코드 표시', async () => {
  const before = blobs.get('t04/live/cloudflare-unresolved-incidents/2026-12-10.json');
  for (const [setup, code] of [[{ status: 429, headers: { 'retry-after': '30' } }, 'rate_limit'], [{ status: 401 }, 'auth'], [{ throw: 'TimeoutError' }, 'timeout'], [{ throw: 'TypeError' }, 'offline'], [{ status: 200, body: { page: {}, incidents: 'x' } }, 'schema_error']]) {
    upstream = Object.assign({ body: {} }, setup);
    const r = await call(live, { method: 'POST' });
    assert.deepStrictEqual(r.body.status, { freshness: 'stale', error_code: code });
    assert.strictEqual(r.body.rows.length, 3);
  }
  assert.strictEqual(blobs.get('t04/live/cloudflare-unresolved-incidents/2026-12-10.json'), before);
});

test('응답 어디에도 저장소 토큰 원문이 없다', async () => {
  upstream = { status: 200, body: { page: { updated_at: '2026-12-10T03:10:00.000Z' }, incidents: [] } };
  const a = await call(live, { method: 'POST' });
  const b = await call(records, {});
  const c = await call(records, { query: { date: '2026-12-09' } });
  for (const x of [a, b, c]) assert.ok(!JSON.stringify(x).includes('fakesecret'));
  assert.strictEqual(c.body.row.locked, true);
});

test.after(() => { Date.now = realNow; });
