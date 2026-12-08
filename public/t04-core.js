/*
 * T04 공통 코어 — 실제 조회(live)와 공식 fixture 재생(replay)이 같은 함수로
 * 정규화·검증·일별 저장(upsert)·전일 대비 계산·오류 분류를 한다.
 * 브라우저(<script>)와 서버(require) 양쪽에서 쓴다.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.T04 = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const TIMEZONE = 'Asia/Seoul';
  const NORMALIZED_KEYS = Object.freeze([
    'signal_id', 'normalized_value', 'unit', 'source_name', 'source_url',
    'source_time', 'fetched_at', 'record_timezone', 'record_date'
  ]);
  const ERROR_CODES = Object.freeze(['timeout', 'auth', 'rate_limit', 'offline', 'schema_error']);

  const LIVE = Object.freeze({
    signal_id: 'cloudflare-unresolved-incidents',
    unit: '건',
    source_name: 'Cloudflare 공식 상태 API',
    source_url: 'https://www.cloudflarestatus.com/api/v2/incidents/unresolved.json',
    deadline_ms: 8000
  });

  const ERROR_TEXT = Object.freeze({
    timeout: '응답이 제한 시간 안에 오지 않았어요. 잠시 뒤 다시 시도하세요.',
    auth: '외부 데이터 원천이 접근을 거절했어요(401/403). 이 사이트 로그인과는 관계없습니다.',
    rate_limit: '외부 원천 호출 제한(429)이에요. 안내된 시간만큼 기다린 뒤 다시 시도하세요.',
    offline: '네트워크 연결이 끊겼어요. 연결을 확인한 뒤 다시 시도하세요.',
    schema_error: '응답 형식이 바뀌어 값을 읽을 수 없어요. 저장하지 않았습니다.'
  });

  function clone(v) { return JSON.parse(JSON.stringify(v)); }

  function kstDate(iso) {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) throw new TypeError('fetched_at must be a valid date-time');
    const parts = new Intl.DateTimeFormat('en', {
      timeZone: TIMEZONE, year: 'numeric', month: '2-digit', day: '2-digit'
    }).formatToParts(d);
    const by = Object.fromEntries(parts.map((p) => [p.type, p.value]));
    return `${by.year}-${by.month}-${by.day}`;
  }

  function validateNormalizedReading(r) {
    if (!r || typeof r !== 'object' || Array.isArray(r)) throw new TypeError('normalized reading must be an object');
    const a = Object.keys(r).sort();
    const e = [...NORMALIZED_KEYS].sort();
    if (a.length !== e.length || a.some((k, i) => k !== e[i])) throw new TypeError('normalized reading keys mismatch');
    if (typeof r.signal_id !== 'string' || !/^[a-z0-9][a-z0-9._-]*$/.test(r.signal_id) || r.signal_id.length > 100) throw new TypeError('signal_id is invalid');
    if (typeof r.normalized_value !== 'number' || !Number.isFinite(r.normalized_value)) throw new TypeError('normalized_value must be a finite number');
    for (const f of ['unit', 'source_name']) {
      if (typeof r[f] !== 'string' || r[f].trim() === '') throw new TypeError(f + ' must be a non-empty string');
    }
    if (r.unit.length > 24 || r.source_name.length > 120) throw new TypeError('unit/source_name too long');
    let u;
    try { u = new URL(r.source_url); } catch (_) { throw new TypeError('source_url must be an absolute URL'); }
    if (u.protocol !== 'https:') throw new TypeError('source_url must use HTTPS');
    if (r.source_time !== null && (typeof r.source_time !== 'string' || Number.isNaN(new Date(r.source_time).getTime()))) throw new TypeError('source_time invalid');
    if (typeof r.fetched_at !== 'string' || Number.isNaN(new Date(r.fetched_at).getTime())) throw new TypeError('fetched_at invalid');
    if (r.record_timezone !== TIMEZONE) throw new TypeError('record_timezone must be Asia/Seoul');
    if (typeof r.record_date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(r.record_date) || r.record_date !== kstDate(r.fetched_at)) {
      throw new TypeError('record_date must be the Asia/Seoul date of fetched_at');
    }
    return true;
  }

  /* 실제 Cloudflare 응답 → 공통 정규화 형식 */
  function normalizeCloudflare(raw, fetchedAt) {
    if (!raw || typeof raw !== 'object' || !Array.isArray(raw.incidents)) throw new TypeError('incidents must be an array');
    const updated = raw.page && raw.page.updated_at;
    if (typeof updated !== 'string' || Number.isNaN(Date.parse(updated))) throw new TypeError('page.updated_at invalid');
    const reading = {
      signal_id: LIVE.signal_id,
      normalized_value: raw.incidents.length,
      unit: LIVE.unit,
      source_name: LIVE.source_name,
      source_url: LIVE.source_url,
      source_time: new Date(updated).toISOString(),
      fetched_at: fetchedAt,
      record_timezone: TIMEZONE,
      record_date: kstDate(fetchedAt)
    };
    validateNormalizedReading(reading);
    return reading;
  }

  /* 외부 응답(실제 또는 재생)을 오류 코드로 분류 — 정상이면 null */
  function classifyTransport(t) {
    if (t.mode === 'timeout') return 'timeout';
    if (t.mode === 'offline') return 'offline';
    const s = t.status;
    if (s === 401 || s === 403) return 'auth';
    if (s === 429) return 'rate_limit';
    if (typeof s === 'number' && s >= 200 && s < 300) return null;
    return 'schema_error';
  }

  function emptyState() {
    return {
      schema_version: 'aleph-t04-evaluation-state-v1',
      daily_readings: [],
      current_reading: null,
      status: null,
      last_delta: null,
      last_comparison: { state: 'insufficient', direction: null, magnitude: null, unit: null },
      last_run: null,
      sequence: 0
    };
  }

  function recordIdFor(r, prefix) { return `${prefix || 'rec'}-${r.signal_id}-${r.record_date}`; }

  function comparisonFor(rows, current) {
    const prev = rows
      .filter((x) => x.signal_id === current.signal_id && x.record_date < current.record_date)
      .sort((a, b) => b.record_date.localeCompare(a.record_date))[0];
    if (!prev) return { state: 'insufficient', direction: null, magnitude: null, unit: null, signed: null, previous_date: null };
    if (prev.unit !== current.unit) return { state: 'unit_mismatch', direction: null, magnitude: null, unit: null, signed: null, previous_date: prev.record_date };
    const signed = current.normalized_value - prev.normalized_value;
    return {
      state: 'comparable',
      direction: signed > 0 ? 'increase' : signed < 0 ? 'decrease' : 'unchanged',
      magnitude: Math.abs(signed), unit: current.unit, signed, previous_date: prev.record_date
    };
  }

  /* 같은 signal_id + record_date 는 한 행으로 갱신, 다음 날짜는 새 행 */
  function applySuccessfulReading(input, reading, meta) {
    meta = meta || {};
    validateNormalizedReading(reading);
    const st = clone(input);
    const i = st.daily_readings.findIndex((x) => x.signal_id === reading.signal_id && x.record_date === reading.record_date);
    const ex = i >= 0 ? st.daily_readings[i] : null;
    const row = Object.assign({}, ex || {}, {
      record_id: ex ? ex.record_id : recordIdFor(reading, meta.id_prefix),
      signal_id: reading.signal_id,
      record_date: reading.record_date,
      normalized_value: reading.normalized_value,
      unit: reading.unit,
      source_url: reading.source_url,
      source_time: reading.source_time,
      first_fetched_at: ex ? ex.first_fetched_at : reading.fetched_at,
      last_fetched_at: reading.fetched_at,
      reading: clone(reading)
    });
    if (i >= 0) st.daily_readings[i] = row; else st.daily_readings.push(row);
    st.daily_readings.sort((a, b) => a.record_date.localeCompare(b.record_date));
    st.current_reading = clone(reading);
    st.status = { freshness: 'fresh', error_code: 'none' };
    st.last_comparison = comparisonFor(st.daily_readings, row);
    st.last_delta = st.last_comparison.magnitude;
    st.sequence += 1;
    st.last_run = {
      fixture_id: meta.fixture_id || null, virtual_now: meta.virtual_now || reading.fetched_at,
      outcome: 'success', error_code: 'none', retry_after_seconds: null, created_row: i < 0
    };
    return st;
  }

  /* 실패: 정상값과 행은 그대로 두고 stale + error_code 만 기록 */
  function applyError(input, code, meta) {
    meta = meta || {};
    if (!ERROR_CODES.includes(code)) throw new TypeError('unsupported error code: ' + code);
    const st = clone(input);
    st.status = { freshness: 'stale', error_code: code };
    st.sequence += 1;
    st.last_run = {
      fixture_id: meta.fixture_id || null, virtual_now: meta.virtual_now || null,
      outcome: 'error', error_code: code,
      retry_after_seconds: meta.retry_after_seconds == null ? null : meta.retry_after_seconds
    };
    return st;
  }

  /* 응답 하나(실제/재생 공통)를 상태에 반영 */
  function applyResponse(state, transport, payload, meta) {
    const code = classifyTransport(transport);
    if (code) return applyError(state, code, meta);
    try { return applySuccessfulReading(state, payload, meta); }
    catch (_) { return applyError(state, 'schema_error', meta); }
  }

  function lastGood(state) {
    const rows = state.daily_readings;
    return rows.length ? rows[rows.length - 1] : null;
  }

  /* 공식 fixture 한 개를 실제 시간 지연까지 재현해 재생 (deadline 초과 → timeout) */
  function replayTransport(fixture, opts) {
    opts = opts || {};
    const t = fixture.transport;
    const scale = opts.timeScale == null ? 1 : opts.timeScale;
    const wait = (ms) => new Promise((res) => setTimeout(res, ms * scale));
    if (t.mode === 'offline') return Promise.resolve({ transport: { mode: 'offline', status: null }, payload: null, waited_ms: 0 });
    const deadline = t.deadline_ms;
    if (t.delay_ms > deadline || t.mode === 'timeout') {
      return wait(deadline).then(() => ({ transport: { mode: 'timeout', status: null }, payload: null, waited_ms: deadline }));
    }
    return wait(t.delay_ms).then(() => ({
      transport: { mode: 'http', status: t.status, headers: t.headers || {} },
      payload: fixture.payload == null ? null : clone(fixture.payload),
      waited_ms: t.delay_ms
    }));
  }

  async function runFixture(state, fixture, opts) {
    const resp = await replayTransport(fixture, opts);
    const ra = resp.transport.headers && resp.transport.headers['retry-after'];
    const meta = {
      fixture_id: fixture.fixture_id, virtual_now: fixture.virtual_now,
      retry_after_seconds: ra ? Number(ra) : null, id_prefix: 'demo'
    };
    return applyResponse(state, resp.transport, resp.payload, meta);
  }

  function checkExpected(state, expected) {
    const lg = lastGood(state);
    const got = {
      freshness: state.status && state.status.freshness,
      error_code: state.status && state.status.error_code,
      row_count: state.daily_readings.length,
      stored_value: lg ? lg.normalized_value : null,
      delta: state.last_delta == null ? null : state.last_delta
    };
    const problems = [];
    for (const k of ['freshness', 'error_code', 'row_count', 'stored_value', 'delta']) {
      if (k in expected && expected[k] !== got[k]) problems.push(`${k}: 기대 ${expected[k]} / 실제 ${got[k]}`);
    }
    if (expected.record_date && lg && lg.record_date !== expected.record_date) problems.push(`record_date: 기대 ${expected.record_date} / 실제 ${lg.record_date}`);
    return { ok: problems.length === 0, got, problems };
  }

  const SEQUENCES = Object.freeze({
    success: ['T04-NORMAL-D1-A', 'T04-NORMAL-D1-B', 'T04-NORMAL-D2'],
    same_day_three: ['T04-NORMAL-D1-A', 'T04-NORMAL-D1-B', 'T04-NORMAL-D1-B'],
    baseline: ['T04-NORMAL-D1-A', 'T04-NORMAL-D1-B'],
    failures: ['T04-TIMEOUT', 'T04-AUTH-401', 'T04-RATE-429', 'T04-OFFLINE', 'T04-SCHEMA-BREAK'],
    recovery: ['T04-NORMAL-D1-A', 'T04-NORMAL-D1-B', 'T04-TIMEOUT', 'T04-RECOVER-D2']
  });

  const FIXTURE_FILES = Object.freeze({
    'T04-NORMAL-D1-A': 'normal-d1-a.json', 'T04-NORMAL-D1-B': 'normal-d1-b.json',
    'T04-NORMAL-D2': 'normal-d2.json', 'T04-TIMEOUT': 'timeout.json',
    'T04-AUTH-401': 'auth-401.json', 'T04-RATE-429': 'rate-429.json',
    'T04-OFFLINE': 'offline.json', 'T04-SCHEMA-BREAK': 'schema-break.json',
    'T04-RECOVER-D2': 'recover-d2.json'
  });

  return {
    TIMEZONE, NORMALIZED_KEYS, ERROR_CODES, ERROR_TEXT, LIVE, SEQUENCES, FIXTURE_FILES,
    kstDate, validateNormalizedReading, normalizeCloudflare, classifyTransport,
    emptyState, comparisonFor, applySuccessfulReading, applyError, applyResponse,
    lastGood, replayTransport, runFixture, checkExpected, clone
  };
});
