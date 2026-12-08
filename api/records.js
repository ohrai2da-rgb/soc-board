// 공용 일별 기록 조회 + 기존 브라우저 원본(12-08, 12-09) 1회 복사
'use strict';
const T04 = require('../public/t04-core.js');
const store = require('./_store.js');
const { RESERVED_DATES, IMPORT_FETCHED_BEFORE, IMPORT_OPEN_UNTIL } = require('./_policy.js');

const SIGNAL = T04.LIVE.signal_id;

function readBody(req) {
  if (req.body && typeof req.body === 'object') return Promise.resolve(req.body);
  return new Promise((resolve) => {
    let s = '';
    req.on('data', (c) => { s += c; if (s.length > 200000) req.destroy(); });
    req.on('end', () => { try { resolve(JSON.parse(s || '{}')); } catch (_) { resolve({}); } });
  });
}

// v1.5가 localStorage에 남긴 행 {day,value,sourceTime,fetched,raw}를 검증만 하고 값은 그대로 옮긴다.
function validateLegacy(row) {
  const f = (m) => { throw new Error(m); };
  if (!row || typeof row !== 'object') f('행 형식 오류');
  const { day, value, sourceTime, fetched, raw } = row;
  if (!RESERVED_DATES.includes(day)) f('보존 대상 날짜가 아님');
  if (!Number.isInteger(value) || value < 0) f('값 오류');
  if (typeof fetched !== 'string' || T04.kstDate(fetched) !== day) f('조회 시각과 날짜 불일치');
  if (Date.parse(fetched) >= Date.parse(IMPORT_FETCHED_BEFORE)) f('새 버전 공개 이후 기록');
  if (!raw || !Array.isArray(raw.incidents) || raw.incidents.length !== value) f('원자료 개수와 값 불일치');
  if (!raw.page || raw.page.updated_at !== sourceTime || !Number.isFinite(Date.parse(sourceTime))) f('원천 시각 불일치');
  for (const x of raw.incidents) if (!x || typeof x.id !== 'string' || typeof x.status !== 'string') f('원자료 항목 오류');
  // 공통 형식으로 정규화(값 변경 없음)
  const reading = {
    signal_id: SIGNAL, normalized_value: value, unit: T04.LIVE.unit, source_name: T04.LIVE.source_name,
    source_url: T04.LIVE.source_url, source_time: new Date(sourceTime).toISOString(), fetched_at: new Date(fetched).toISOString(),
    record_timezone: T04.TIMEZONE, record_date: day
  };
  T04.validateNormalizedReading(reading);
  return reading;
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    if (req.method === 'GET') {
      const index = await store.readIndex(SIGNAL);
      const date = req.query && req.query.date;
      if (date) {
        const row = await store.readRow(SIGNAL, String(date));
        return row ? res.json({ row }) : res.status(404).json({ error: 'not found' });
      }
      const rows = index.rows;
      const latest = rows.length ? rows[rows.length - 1] : null;
      return res.json({
        signal_id: SIGNAL, rows,
        comparison: latest ? T04.comparisonFor(rows, latest) : null,
        reserved_dates: RESERVED_DATES,
        import_open: Date.now() < Date.parse(IMPORT_OPEN_UNTIL) && RESERVED_DATES.some((d) => !rows.some((r) => r.record_date === d))
      });
    }
    if (req.method !== 'POST') return res.status(405).json({ error: 'method not allowed' });

    const body = await readBody(req);
    if (body.action !== 'import-legacy') return res.status(400).json({ error: 'invalid request' });
    if (Date.now() >= Date.parse(IMPORT_OPEN_UNTIL)) return res.status(403).json({ error: '가져오기 기간 종료' });
    const input = Array.isArray(body.rows) ? body.rows.slice(0, 4) : [];
    const index = await store.readIndex(SIGNAL);
    const results = [];
    for (const legacy of input) {
      const day = legacy && legacy.day;
      try {
        if (index.rows.some((r) => r.record_date === day)) { results.push({ day, result: 'already_stored_unchanged' }); continue; }
        const reading = validateLegacy(legacy);
        let st = T04.emptyState();
        st = T04.applySuccessfulReading(st, reading, { id_prefix: 'live' });
        const row = Object.assign({}, st.daily_readings[0], {
          first_fetched_at: reading.fetched_at,
          origin: 'browser-localStorage:soc-real-v1',
          locked: true,
          raw: legacy.raw,
          original_row: legacy,
          stored_at: new Date().toISOString()
        });
        index.rows = await store.upsertRow(SIGNAL, row);
        results.push({ day, result: 'stored_locked', value: row.normalized_value });
      } catch (e) { results.push({ day, result: 'rejected', reason: e.message }); }
    }
    return res.json({ results, rows: index.rows });
  } catch (e) {
    return res.status(503).json({ error: 'storage unavailable' });
  }
};
