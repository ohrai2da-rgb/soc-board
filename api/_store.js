// 공용 일별 저장소 (Vercel Blob, private). 비밀 토큰은 서버 환경변수에만 있고 응답에 넣지 않는다.
// 키: t04/live/<signal_id>/<record_date>.json  → signal_id + record_date 당 객체 1개 (덮어쓰기 = upsert)
// 색인: t04/live/<signal_id>/index.json       → 행 요약 목록 (읽기 1회로 기록 전체 표시)
'use strict';

const API = 'https://vercel.com/api/blob';
const API_VERSION = '13';

function auth() {
  const token = process.env.BLOB_READ_WRITE_TOKEN;
  if (!token) throw new Error('storage not configured');
  const storeId = token.split('_')[3] || '';
  return { token, storeId: storeId.replace(/^store_/, '') };
}

const prefix = (signal) => `t04/live/${signal}`;

async function getJson(pathname) {
  const { token, storeId } = auth();
  const url = `https://${storeId}.private.blob.vercel-storage.com/${pathname}?cache=0`;
  const r = await fetch(url, { headers: { authorization: `Bearer ${token}` }, cache: 'no-store', signal: AbortSignal.timeout(6000) });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error('storage read ' + r.status);
  return r.json();
}

async function putJson(pathname, value) {
  const { token, storeId } = auth();
  const r = await fetch(`${API}/?${new URLSearchParams({ pathname })}`, {
    method: 'PUT',
    headers: {
      authorization: `Bearer ${token}`,
      'x-api-version': API_VERSION,
      'x-vercel-blob-store-id': storeId,
      'x-vercel-blob-access': 'private',
      'x-add-random-suffix': '0',
      'x-allow-overwrite': '1',
      'x-cache-control-max-age': '60',
      'x-content-type': 'application/json'
    },
    body: JSON.stringify(value, null, 2),
    signal: AbortSignal.timeout(8000)
  });
  if (!r.ok) throw new Error('storage write ' + r.status);
  return true;
}

async function readIndex(signal) {
  const idx = await getJson(`${prefix(signal)}/index.json`);
  return idx && Array.isArray(idx.rows) ? idx : { signal_id: signal, rows: [] };
}

async function readRow(signal, date) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  return getJson(`${prefix(signal)}/${date}.json`);
}

function summary(row) {
  return {
    record_id: row.record_id, signal_id: row.signal_id, record_date: row.record_date,
    normalized_value: row.normalized_value, unit: row.unit, source_url: row.source_url,
    source_time: row.source_time, first_fetched_at: row.first_fetched_at, last_fetched_at: row.last_fetched_at,
    origin: row.origin, locked: !!row.locked
  };
}

// 행 객체를 먼저 쓰고 색인을 갱신한다. 같은 날짜 = 같은 객체 경로라 행이 둘로 늘지 않는다.
async function upsertRow(signal, row) {
  await putJson(`${prefix(signal)}/${row.record_date}.json`, row);
  const idx = await readIndex(signal);
  const rows = idx.rows.filter((r) => r.record_date !== row.record_date);
  rows.push(summary(row));
  rows.sort((a, b) => a.record_date.localeCompare(b.record_date));
  await putJson(`${prefix(signal)}/index.json`, { signal_id: signal, updated_at: new Date().toISOString(), rows });
  return rows;
}

module.exports = { readIndex, readRow, upsertRow, summary };
