// 실제 조회: Cloudflare 공식 상태 API → 공통 코어로 정규화·분류 → 공용 일별 저장소에 upsert
'use strict';
const T04 = require('../public/t04-core.js');
const store = require('./_store.js');
const { RESERVED_DATES, WRITE_THROTTLE_MS } = require('./_policy.js');

async function fetchUpstream() {
  let r;
  try {
    r = await fetch(T04.LIVE.source_url, { signal: AbortSignal.timeout(T04.LIVE.deadline_ms), cache: 'no-store' });
  } catch (e) {
    const timeout = e && (e.name === 'TimeoutError' || e.name === 'AbortError');
    return { transport: { mode: timeout ? 'timeout' : 'offline', status: null }, payload: null };
  }
  const headers = { 'retry-after': r.headers.get('retry-after') };
  let body = null;
  try { body = await r.json(); } catch (_) { body = null; }
  return { transport: { mode: 'http', status: r.status, headers }, payload: body };
}

// 기존 v1.5와 같은 축약 원자료 (incident id·status만)
function trimRaw(j) {
  if (!j || typeof j !== 'object') return j;
  return {
    page: { updated_at: j.page && j.page.updated_at },
    incidents: Array.isArray(j.incidents) ? j.incidents.map((x) => ({ id: x.id, status: x.status })) : j.incidents
  };
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST' && req.method !== 'GET') return res.status(405).json({ error: 'method not allowed' });
  const signal = T04.LIVE.signal_id;

  let index;
  try { index = await store.readIndex(signal); }
  catch (_) { index = null; }
  const rows = index ? index.rows : [];
  let state = Object.assign(T04.emptyState(), { daily_readings: T04.clone(rows) });

  const fetchedAt = new Date().toISOString();
  const up = await fetchUpstream();
  const raw = trimRaw(up.payload);
  const code = T04.classifyTransport(up.transport);
  let reading = null;
  if (!code) {
    try { reading = T04.normalizeCloudflare(up.payload, fetchedAt); } catch (_) { reading = null; }
  }
  const ra = up.transport.headers && up.transport.headers['retry-after'];
  const meta = { retry_after_seconds: ra ? Number(ra) : null, id_prefix: 'live' };
  state = reading
    ? T04.applySuccessfulReading(state, reading, meta)
    : T04.applyError(state, code || 'schema_error', meta);

  let persisted = { written: false, reason: null };
  let finalRows = rows;
  if (reading) {
    const existing = rows.find((r) => r.record_date === reading.record_date);
    const newRow = state.daily_readings.find((r) => r.record_date === reading.record_date);
    if (!index) persisted.reason = 'storage_unavailable';
    else if (RESERVED_DATES.includes(reading.record_date)) persisted.reason = 'reserved_date_preserved';
    else if (existing && existing.locked) persisted.reason = 'locked_row_preserved';
    else if (existing && existing.normalized_value === reading.normalized_value && existing.source_time === reading.source_time &&
      Date.parse(fetchedAt) - Date.parse(existing.last_fetched_at) < WRITE_THROTTLE_MS) persisted.reason = 'unchanged_recently_saved';
    else {
      try {
        const full = Object.assign({}, newRow, { origin: 'live', locked: false, raw, stored_at: fetchedAt });
        finalRows = await store.upsertRow(signal, full);
        persisted = { written: true, reason: existing ? 'same_day_updated' : 'new_day_created' };
      } catch (_) { persisted.reason = 'storage_write_failed'; }
    }
  }

  // 화면의 "어제 대비"는 저장된 일별 값 두 개로 다시 계산한다
  const latest = finalRows.length ? finalRows[finalRows.length - 1] : null;
  const comparison = latest ? T04.comparisonFor(finalRows, latest) : null;

  return res.status(200).json({
    status: state.status,
    error_text: code || !reading ? T04.ERROR_TEXT[state.status.error_code] : null,
    retry_after_seconds: meta.retry_after_seconds,
    upstream_http_status: up.transport.status,
    reading,
    raw,
    persisted,
    rows: finalRows,
    comparison,
    storage: index ? 'ok' : 'unavailable'
  });
};
