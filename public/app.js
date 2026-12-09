/* 나만 안 되는 거야? — 화면 동작
 * 실제 값: /api/live(조회+저장), /api/records(공용 일별 기록), /api/status(서비스 18곳 상태)
 * 실험실: 공식 fixture 9개를 t04-core.js의 같은 정규화·저장 함수로 재생 (메모리 안에서만, 실제 기록과 분리)
 * 기존 브라우저 기록(localStorage 'soc-real-v1')은 읽기만 한다. 쓰기·삭제하지 않는다.
 */
(function () {
  'use strict';
  const T = window.T04;
  const $ = (id) => document.getElementById(id);
  const LEGACY_KEY = 'soc-real-v1';
  const fmt = (t) => (t && Number.isFinite(Date.parse(t)) ? new Date(t).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' }) : '—');
  const el = (tag, attrs, ...kids) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (k === 'class') n.className = v; else if (k === 'text') n.textContent = v;
      else if (k.startsWith('on')) n.addEventListener(k.slice(2), v); else if (v !== false && v != null) n.setAttribute(k, v);
    }
    for (const c of kids) if (c != null) n.append(c);
    return n;
  };

  /* ---------------- 서비스 18곳 (/api/status: Statuspage 17곳 + 카카오 API 상태) ---------------- */
  const SERVICES = [
    { name: 'GitHub', url: 'https://www.githubstatus.com' },
    { name: 'Vercel', url: 'https://www.vercel-status.com' },
    { name: 'Discord', url: 'https://discordstatus.com' },
    { name: 'Cloudflare', url: 'https://www.cloudflarestatus.com' },
    { name: 'Epic Games', url: 'https://status.epicgames.com' },
    { name: '카카오톡(카카오 API)', url: 'https://developers.kakao.com/status' },
    { name: 'ChatGPT(OpenAI)', url: 'https://status.openai.com' },
    { name: 'Notion', url: 'https://www.notion-status.com' },
    { name: 'Zoom', url: 'https://status.zoom.us' },
    { name: 'Dropbox', url: 'https://status.dropbox.com' },
    { name: 'Atlassian (Jira·Trello)', url: 'https://status.atlassian.com' },
    { name: '1Password', url: 'https://status.1password.com' },
    { name: 'Netlify', url: 'https://www.netlifystatus.com' },
    { name: 'Twitch (게임 방송)', url: 'https://status.twitch.tv' },
    { name: 'Guilded (게이머 커뮤니티)', url: 'https://guilded.statuspage.io' },
    { name: 'LastPass (비밀번호 보안)', url: 'https://status.lastpass.com' },
    { name: 'Proton (보안 메일·VPN)', url: 'https://status.proton.me' },
    { name: 'Twilio (문자·통화)', url: 'https://status.twilio.com' }
  ];
  const svc = SERVICES.map(() => ({ state: 'muted', label: '조회 중', desc: '', updated: null }));
  const IND = { none: ['good', '정상'], minor: ['warn', '일부 지연'], major: ['bad', '일부 장애'], critical: ['bad', '중대 장애'], maintenance: ['warn', '점검 중'] };

  /* 캐릭터 위치 (room-v4.webp 1774×529 기준 픽셀 → %) */
  const W = 1774, H = 529;
  const CHARS = [
    { key: 'game', cut: [340, 93, 564, 288], name: '게임', ids: [4, 13, 14], box: [330, 49, 556, 271], text: '게임 서비스 담당 — Epic Games, Twitch(게임 방송), Guilded(게이머 커뮤니티) 공식 상태를 봅니다.' },
    { key: 'msg', cut: [553, 110, 777, 300], name: '메신저', ids: [2, 5, 8, 17], box: [560, 64, 756, 287], text: '메신저 담당 — Discord, 카카오톡(카카오 로그인·메시지 API), Zoom, Twilio(문자·통화) 공식 상태를 봅니다.' },
    { key: 'cloud', cut: [1176, 88, 1402, 270], name: '클라우드', ids: [1, 9, 10, 12], box: [1185, 51, 1426, 269], text: '클라우드 담당 — Vercel, Dropbox, Atlassian(Jira·Trello), Netlify 공식 상태를 봅니다.' },
    { key: 'dev', cut: [266, 300, 587, 510], name: '개발', ids: [0, 6, 7], box: [275, 259, 582, 495], text: '개발 담당 — GitHub, ChatGPT(OpenAI), Notion 공식 상태를 봅니다.' },
    { key: 'sec', cut: [1180, 300, 1490, 510], name: '인터넷·보안', ids: [3, 11, 15, 16], box: [1190, 259, 1492, 497], text: '인터넷·보안 담당 — Cloudflare(미해결 장애 수 포함), 1Password, LastPass, Proton 공식 상태를 봅니다.', live: true },
    { key: 'chief', cut: [620, 130, 1160, 529], cutOutside: true, name: '센터장', ids: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17], box: [650, 4, 1140, 466], shape: [[755, 4], [1094, 4], [1094, 250], [1140, 250], [1140, 466], [650, 466], [650, 250], [755, 250]], text: '센터장 — 오늘 열여덟 서비스의 공식 상태를 한눈에 봅니다.', live: true }
  ];
  const pct = (v, total) => (v / total * 100).toFixed(3) + '%';
  const badges = {};
  for (const c of CHARS) {
    const [x1, y1, x2, y2] = c.box;
    const b = el('button', { type: 'button', class: 'spot', 'aria-label': c.name + ' 담당자 — 상태 자세히 보기', title: c.name + ' 관제', onclick: () => openChar(c) },
      el('span', { class: 'sr', text: c.name }));
    Object.assign(b.style, { left: pct(x1, W), top: pct(y1, H), width: pct(x2 - x1, W), height: pct(y2 - y1, H) });
    // 마우스를 올리면 캐릭터 윤곽을 따라 네온이 반짝이도록, 캐릭터만 오려 낸 그림을 같은 자리에 겹쳐 둔다
    const bw = x2 - x1, bh = y2 - y1, [cx1, cy1, cx2, cy2] = c.cut;
    const cut = el('img', { class: 'cut', src: '/cut/' + c.key + '.webp', alt: '', 'aria-hidden': 'true', draggable: 'false' });
    Object.assign(cut.style, { left: ((cx1 - x1) / bw * 100) + '%', top: ((cy1 - y1) / bh * 100) + '%', width: ((cx2 - cx1) / bw * 100) + '%', height: ((cy2 - cy1) / bh * 100) + '%' });
    if (c.cutOutside) {
      // 센터장은 무대까지 함께 빛나도록 넓게 오려 낸 그림을 버튼 밖(그림 위)에 둔다
      cut.className = 'bubglow cut-' + c.key;
      Object.assign(cut.style, { left: pct(cx1, W), top: pct(cy1, H), width: pct(cx2 - cx1, W), height: pct(cy2 - cy1, H) });
      $('spots').before(cut);
    } else b.append(cut);
    // 센터장 클릭 영역: 위는 말풍선·센터장, 아래는 넓은 무대 모양
    if (c.shape) b.style.clipPath = 'polygon(' + c.shape.map(([px, py]) => ((px - x1) / bw * 100).toFixed(2) + '% ' + ((py - y1) / bh * 100).toFixed(2) + '%').join(',') + ')';
    b.dataset.key = c.key;
    $('spots').append(b);
    $('mobileNav').append(el('button', { type: 'button', text: c.name, onclick: () => openChar(c) }));
  }
  /* 배경 그림의 빈 말풍선 안에 선명한 글자와 아이콘을 넣는다 */
  const LBL_ICON = {
    game: '<path fill="#1f2b73" d="M7.2 6h9.6C19.9 6 22 8.6 22 11.7c0 1.2-.3 2.3-.7 3.3l-.8 1.9c-.7 1.6-2.7 2-3.9.8L14.9 16H9.1l-1.7 1.7c-1.2 1.2-3.2.8-3.9-.8l-.8-1.9C2.3 14 2 12.9 2 11.7 2 8.6 4.1 6 7.2 6z"/><rect x="5.6" y="10.3" width="4.2" height="1.4" rx=".5" fill="#fff"/><rect x="7" y="8.9" width="1.4" height="4.2" rx=".5" fill="#fff"/><circle cx="15.6" cy="10.2" r="1.15" fill="#ffd34d"/><circle cx="17.9" cy="12.2" r="1.15" fill="#ff6fa8"/><circle cx="15.6" cy="12.9" r="1.15" fill="#6fe3ff"/>',
    msg: '<path fill="#2f7de1" d="M5 5h14a3 3 0 0 1 3 3v6a3 3 0 0 1-3 3h-7l-4.5 3.5V17H5a3 3 0 0 1-3-3V8a3 3 0 0 1 3-3z"/><circle cx="8" cy="11" r="1.3" fill="#fff"/><circle cx="12" cy="11" r="1.3" fill="#fff"/><circle cx="16" cy="11" r="1.3" fill="#fff"/>',
    cloud: '<path fill="#4cc3f2" d="M7 19h10.5a4.5 4.5 0 0 0 .7-8.95A6.5 6.5 0 0 0 5.7 9.2 4.9 4.9 0 0 0 7 19z"/>',
    dev: '<path fill="none" stroke="#2b6fe0" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" d="M8 6.5L2.5 12 8 17.5M16 6.5l5.5 5.5-5.5 5.5M13.8 5l-3.6 14"/>',
    sec: '<circle cx="11" cy="12" r="9" fill="none" stroke="#2b6fe0" stroke-width="2"/><path fill="none" stroke="#2b6fe0" stroke-width="1.8" d="M2 12h18M11 3c-3.2 5-3.2 13 0 18M11 3c3.2 5 3.2 13 0 18M4 7.5h14M4 16.5h14"/><path fill="#ffc83d" d="M37 2l9 3.4v6.8c0 5.6-3.8 9.4-9 11.2-5.2-1.8-9-5.6-9-11.2V5.4z"/><path fill="#2b6fe0" d="M37 5.5l6 2.3v4.4c0 3.8-2.5 6.3-6 7.6-3.5-1.3-6-3.8-6-7.6V7.8z"/><path fill="#fff" d="M36 9h2v2.2h2.2v2H38v2.2h-2v-2.2h-2.2v-2H36z"/>'
  };
  const LBLS = [
    { key: 'game', text: '게임', box: [342, 56, 480, 96], bub: [320, 35, 505, 130] },
    { key: 'msg', text: '메신저', box: [575, 73, 705, 110], bub: [550, 50, 730, 140] },
    { key: 'cloud', text: '클라우드', box: [1265, 56, 1420, 96], bub: [1240, 35, 1445, 125] },
    { key: 'dev', text: '개발', box: [308, 266, 455, 308], bub: [285, 245, 480, 345] },
    { key: 'sec', text: '인터넷·보안', box: [1277, 265, 1477, 307], bub: [1255, 245, 1500, 345] }
  ];
  for (const l of LBLS) {
    const [x1, y1, x2, y2] = l.box;
    const n = el('div', { class: 'lbl lbl-' + l.key, 'aria-hidden': 'true' });
    n.innerHTML = '<svg viewBox="0 0 ' + (l.key === 'sec' ? 48 : 24) + ' 24" class="' + (l.key === 'sec' ? 'wide' : '') + '">' + LBL_ICON[l.key] + '</svg>';
    n.append(el('span', { text: l.text }));
    // 배경 그림의 빈 흰 말풍선 안쪽에 글자와 아이콘을 넣는다
    Object.assign(n.style, { left: pct(x1, W), top: pct(y1, H), width: pct(x2 - x1, W), height: pct(y2 - y1, H) });
    $('spots').before(n);
    // 캐릭터에 마우스를 올리면 말풍선(꼬리 포함)도 윤곽을 따라 함께 네온으로 빛나도록, 오려 낸 말풍선 그림을 겹친다
    const [bx1, by1, bx2, by2] = l.bub;
    const glow = el('img', { class: 'bubglow bub-' + l.key, src: '/cut/bub-' + l.key + '.webp', alt: '', 'aria-hidden': 'true', draggable: 'false' });
    Object.assign(glow.style, { left: pct(bx1, W), top: pct(by1, H), width: pct(bx2 - bx1, W), height: pct(by2 - by1, H) });
    $('spots').before(glow);
  }
  // 센터장 말풍선("오늘은 어떤 서비스가 안 되시나요?")도 오려 내어, 센터장에 마우스를 올리면 함께 빛나게 한다
  {
    const [bx1, by1, bx2, by2] = [730, 5, 1120, 200];
    const glow = el('img', { class: 'bubglow bub-chief', src: '/cut/bub-chief.webp', alt: '', 'aria-hidden': 'true', draggable: 'false' });
    Object.assign(glow.style, { left: pct(bx1, W), top: pct(by1, H), width: pct(bx2 - bx1, W), height: pct(by2 - by1, H) });
    $('spots').before(glow);
  }
  const rank = { bad: 3, warn: 2, muted: 1, good: 0 };
  function worst(ids) { return ids.map((i) => svc[i].state).sort((a, b) => rank[b] - rank[a])[0]; }
  function paintBadges() {
    for (const c of CHARS) {
      const bd = badges[c.key]; if (!bd) continue;
      const w = worst(c.ids);
      bd.className = 'badge ' + w;
      bd.lastChild.textContent = { good: '정상', warn: '주의', bad: '장애', muted: '미확인' }[w];
    }
  }

  async function getJSON(url, opts) {
    const r = await fetch(url, Object.assign({ cache: 'no-store', signal: AbortSignal.timeout(15000) }, opts || {}));
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r.json();
  }

  async function loadServices() {
    await Promise.all(SERVICES.map(async (s, i) => {
      try {
        const j = await getJSON('/api/status?kind=service&i=' + i);
        const ind = j.status && j.status.indicator;
        if (!ind || !j.status.description) throw new Error('형식 오류');
        const [state, label] = IND[ind] || ['muted', '상태 미확인'];
        svc[i] = { state, label, desc: j.status.description, updated: j.page && j.page.updated_at };
      } catch (e) { svc[i] = { state: 'muted', label: '수신 실패', desc: '다시 조회가 필요합니다', updated: null }; }
    }));
    paintServices();
  }
  function paintServices() {
    const n = (s) => svc.filter((x) => x.state === s).length;
    const good = n('good'), warn = n('warn'), bad = n('bad'), total = SERVICES.length, unk = total - good - warn - bad;
    $('kUnknown').textContent = unk + '곳';
    const withUnit = (n) => (unk === total ? ['—'] : [String(n), el('span', { class: 'unit', text: '건' })]);
    $('kBad').replaceChildren(...withUnit(bad));
    $('kRisk').replaceChildren(...withUnit(warn + bad));
    $('kAvail').textContent = unk === total ? '—' : Math.round(good / SERVICES.length * 100) + '%';
    $('kSvc').textContent = '정상 ' + good + ' / 주의 ' + (warn + bad);
    paintBadges();
  }

  /* ---------------- 실제 기록 (공용 저장소) ---------------- */
  let rows = [], comparison = null, live = null, liveStatus = null, liveError = null, storage = '확인 중', importOpen = false;

  function lastRow() { return rows.length ? rows[rows.length - 1] : null; }
  function headline() {
    if (live && liveStatus && liveStatus.freshness === 'fresh') return { value: live.reading.normalized_value, unit: live.reading.unit, fetched: live.reading.fetched_at, source: live.reading.source_time, stale: false };
    const r = lastRow();
    return r ? { value: r.normalized_value, unit: r.unit, fetched: r.last_fetched_at, source: r.source_time, stale: true } : null;
  }
  function deltaText() {
    if (!comparison || comparison.state !== 'comparable') return '기록 부족';
    const s = comparison.signed;
    return (s > 0 ? '+' : '') + s;
  }
  function paintLive() {
    const h = headline();
    $('kValue').replaceChildren(h ? h.value : '—', el('span', { class: 'unit', text: '건' }));
    const d = deltaText();
    $('kDelta').textContent = d === '기록 부족' ? '기록 부족 (저장된 이전 날짜 없음)' : d + ' 건' + (comparison && comparison.previous_date ? ' (' + comparison.previous_date + ' → ' + lastRow().record_date + ')' : '');
    const done = live && live.raw && Array.isArray(live.raw.incidents) ? live.raw.incidents.filter((x) => x.status === 'monitoring').length : null;
    $('kDone').replaceChildren(done == null ? '—' : done, done == null ? '' : el('span', { class: 'unit', text: '건' }));
    const op = $('kOp');
    if (!liveStatus) { op.textContent = '조회 중'; op.className = 'kv small'; }
    else if (liveStatus.freshness === 'fresh') { op.textContent = '정상 운영'; op.className = 'kv small good'; }
    else { op.textContent = '오래된 값'; op.className = 'kv small warn'; }
    $('fetchedTime').textContent = fmt(h && h.fetched);
    $('sourceTime').textContent = fmt(h && h.source);
    $('lastValue').textContent = h ? h.value + ' 건 · ' + fmt(h.fetched) + (h.stale ? ' (오래된 값)' : '') : '—';
    const ls = $('liveState');
    if (!liveStatus) { ls.textContent = '조회 중'; ls.className = ''; }
    else if (liveStatus.freshness === 'fresh') { ls.textContent = 'fresh · none — 정상 수신'; ls.className = 'st-fresh'; }
    else { ls.textContent = 'stale · ' + liveStatus.error_code + ' — 마지막 정상값 유지'; ls.className = 'st-stale'; }
    $('storeState').textContent = storage;
    // 최근 이력: 가장 최근 2일
    const tb = $('history'); tb.replaceChildren();
    for (const r2 of rows.slice(-2)) {
      tb.append(el('tr', {},
        el('td', {}, r2.record_date, r2.locked ? el('span', { class: 'lock', title: '기존 브라우저 원본 · 변경 잠금', text: '🔒' }) : null),
        el('td', {}, el('span', { class: 'pill' + (r2.normalized_value === 0 ? ' zero' : ''), text: r2.normalized_value + '건' })),
        el('td', { text: fmt(r2.source_time) })));
    }
    $('historyEmpty').hidden = rows.length > 0;
    if (!rows.length) $('historyEmpty').textContent = storage === '연결 실패' ? '공용 저장소에 연결하지 못했어요. 다시 조회해 주세요.'
      : legacyRows().length ? '아직 저장된 일별 기록이 없습니다. 위 「이 브라우저 기록 복사」로 기존 기록을 옮길 수 있어요.'
      : '아직 저장된 일별 기록이 없습니다. (이 브라우저에는 이전 버전 기록이 없어요)';
    $('importBtn').hidden = !legacyCandidates().length;
  }

  async function loadRecords() {
    try {
      const j = await getJSON('/api/records');
      rows = j.rows || []; comparison = j.comparison; importOpen = !!j.import_open; storage = '공용 저장소 · ' + rows.length + '일';
    } catch (e) { storage = '연결 실패'; }
    paintLive();
  }

  let busy = false;
  async function refreshLive() {
    if (busy) return; busy = true;
    $('refresh').setAttribute('aria-busy', 'true');
    try {
      const j = await getJSON('/api/live', { method: 'POST' });
      liveStatus = j.status; liveError = j.error_text;
      if (j.reading) live = j;
      if (Array.isArray(j.rows) && j.storage === 'ok') { rows = j.rows; comparison = j.comparison; storage = '공용 저장소 · ' + rows.length + '일' + persistNote(j.persisted); }
      lastLive = j;
    } catch (e) {
      // 이 사이트 서버까지 못 간 경우: 브라우저 쪽 오프라인/시간초과로 분류, 저장값은 그대로
      const code = e && e.name === 'TimeoutError' ? 'timeout' : 'offline';
      liveStatus = { freshness: 'stale', error_code: code }; liveError = T.ERROR_TEXT[code];
    } finally {
      busy = false; $('refresh').removeAttribute('aria-busy'); paintLive();
    }
  }
  let lastLive = null;
  function persistNote(p) {
    if (!p) return '';
    return { new_day_created: ' · 오늘 행 새로 저장', same_day_updated: ' · 오늘 행 갱신', unchanged_recently_saved: ' · 변동 없음', reserved_date_preserved: ' · 12/8·12/9 원본 보호', locked_row_preserved: ' · 잠긴 원본 보호', storage_write_failed: ' · 저장 실패(기존 값 유지)', storage_unavailable: ' · 저장소 연결 실패' }[p.reason] || '';
  }

  // 「내역 조회」: 지금 다시 조회한 뒤, 이번 조회 결과와 저장된 일별 내역을 팝업으로 보여 준다
  $('refresh').addEventListener('click', async () => {
    openDialog('내역 조회', el('p', { class: 'note', text: '공식 원천에서 지금 다시 받아오는 중…' }));
    await Promise.all([refreshLive(), loadServices()]);
    openHistory(true);
  });

  /* ---------------- 기존 브라우저 원본(읽기 전용) → 공용 저장소 복사 ---------------- */
  function legacyRows() {
    try {
      const v = JSON.parse(localStorage.getItem(LEGACY_KEY) || '[]');
      return Array.isArray(v) ? v : [];
    } catch (_) { return []; }
  }
  function legacyCandidates() {
    if (!importOpen) return [];
    return legacyRows().filter((r) => r && ['2026-12-08', '2026-12-09'].includes(r.day) && !rows.some((x) => x.record_date === r.day));
  }
  $('importBtn').addEventListener('click', () => {
    const c = legacyCandidates();
    const body = el('div', {},
      el('p', { text: '이 브라우저에 저장된 기존 실제 조회 기록입니다. 값을 바꾸지 않고 그대로 공용 저장소에 복사하고, 복사본은 잠가서 다시 바꿀 수 없게 합니다. 이 브라우저의 원본은 지우지 않습니다.' }),
      table(['KST 날짜', '값', '원천 시각', '조회 시각'], c.map((r) => [r.day, r.value + ' 건', fmt(r.sourceTime), fmt(r.fetched)])),
      el('div', { class: 'row' }, el('button', { type: 'button', class: 'dbtn primary', text: '그대로 복사하기', onclick: async (ev) => {
        ev.target.disabled = true;
        try {
          const j = await getJSON('/api/records', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'import-legacy', rows: c }) });
          rows = j.rows || rows;
          const res = j.results.map((x) => x.day + ': ' + ({ stored_locked: '복사 완료(잠금)', already_stored_unchanged: '이미 있음(변경 안 함)', rejected: '거부 — ' + x.reason }[x.result] || x.result)).join('\n');
          body.append(el('pre', { text: res }));
          await loadRecords();
        } catch (e) { body.append(el('p', { class: 'ng', text: '복사 실패: ' + e.message + ' — 원본은 그대로 있습니다.' })); ev.target.disabled = false; }
      } })));
    openDialog('기존 실제 기록 복사', body);
  });

  /* ---------------- 팝업 ---------------- */
  const dlg = $('dlg');
  function openDialog(title, node) {
    $('dlgTitle').textContent = title;
    $('dlgBody').replaceChildren(node);
    if (!dlg.open) dlg.showModal();
    $('dlgBody').scrollTop = 0;
  }
  $('dlgClose').addEventListener('click', () => dlg.close());
  dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
  dlg.addEventListener('close', () => document.querySelectorAll('.spot.active').forEach((b) => b.classList.remove('active')));
  function table(head, body) {
    return el('table', {}, el('thead', {}, el('tr', {}, ...head.map((h) => el('th', { text: h })))),
      el('tbody', {}, ...body.map((r) => el('tr', {}, ...r.map((c) => (c instanceof Node ? el('td', {}, c) : el('td', { text: String(c) })))))));
  }

  function openChar(c) {
    document.querySelectorAll('.spot').forEach((b) => b.classList.toggle('active', b.dataset.key === c.key));
    const grid = el('div', { class: 'svcgrid' }, ...c.ids.map((i) => el('div', { class: 'svc' },
      el('b', { text: SERVICES[i].name }),
      el('p', { class: svc[i].state, text: svc[i].label }),
      el('p', { class: 'note', text: (svc[i].desc || '') }),
      el('p', { class: 'note', text: '출처 시각 ' + fmt(svc[i].updated) }),
      el('p', {}, el('a', { href: SERVICES[i].url, target: '_blank', rel: 'noopener noreferrer', text: '공식 상태 페이지 ↗' })))));
    const node = el('div', {}, el('p', { text: c.text }), grid);
    if (c.live) {
      const h = headline();
      node.append(el('h3', { text: 'Cloudflare 미해결 장애 (실제 조회)' }),
        el('p', {}, el('span', { class: 'big', text: h ? h.value + ' 건' : '—' }), ' ', liveStatus ? el('span', { class: 'chip ' + liveStatus.freshness, text: liveStatus.freshness + ' · ' + liveStatus.error_code }) : null),
        el('p', { class: 'note', text: '어제 대비 ' + deltaText() + (comparison && comparison.state === 'comparable' ? ' 건 (' + comparison.previous_date + ' → ' + lastRow().record_date + ', 저장된 두 값으로 계산)' : '') }));
    }
    node.append(el('p', { class: 'note', text: '상태 값은 각 서비스의 공식 상태 API(/api/v2/status.json)를 이 사이트 서버가 대신 받아 보여 주는 것입니다. 로그인·개인정보가 필요 없습니다.' }));
    openDialog(c.name + ' 관제', node);
  }

  $('allHistory').addEventListener('click', () => openHistory(false));
  function openHistory(justFetched) {
    const node = el('div', {},
      el('p', { text: '공용 저장소에 남은 실제 일별 기록 전체입니다. 같은 KST 날짜에 여러 번 조회해도 한 행으로 갱신되고, 다음 날짜에 성공하면 새 행이 생깁니다. 🔒 표시는 기존 브라우저에 있던 원본을 값 그대로 복사해 잠근 행입니다.' }),
      rows.length ? table(['KST 날짜', '값', '원천 갱신 시각', '처음 / 마지막 조회', '기록 ID', '출처'], rows.map((r) => [
        r.record_date + (r.locked ? ' 🔒' : ''), r.normalized_value + ' ' + r.unit, fmt(r.source_time), fmt(r.first_fetched_at) + ' / ' + fmt(r.last_fetched_at), r.record_id, r.origin === 'live' ? '실시간 조회' : '기존 브라우저 원본'])) : el('p', { class: 'note', text: storage === '연결 실패' ? '공용 저장소 연결 실패' : '아직 저장된 기록이 없습니다.' }));
    const sub = rows.filter((r) => r.record_date === '2026-12-08' || r.record_date === '2026-12-09');
    node.append(el('h3', { text: '어제 대비 다시 계산' }));
    if (comparison && comparison.state === 'comparable') {
      const prev = rows.find((r) => r.record_date === comparison.previous_date), cur = lastRow();
      node.append(el('p', { text: `${cur.record_date} 값 ${cur.normalized_value} − ${prev.record_date} 값 ${prev.normalized_value} = ${comparison.signed} ${cur.unit} → 화면 표시 "${deltaText()} 건"` }));
    } else node.append(el('p', { class: 'note', text: '비교할 이전 날짜 기록이 아직 없습니다.' }));
    if (sub.length === 2) node.append(el('p', { class: 'note', text: `2026-12-08 → 2026-12-09: ${sub[0].normalized_value} → ${sub[1].normalized_value} (${sub[1].normalized_value - sub[0].normalized_value >= 0 ? '+' : ''}${sub[1].normalized_value - sub[0].normalized_value} 건)` }));
    const leg = legacyRows();
    if (!leg.length) node.append(el('h3', { text: '이 브라우저의 기존 기록' }), el('p', { class: 'note', text: '이 브라우저(이 주소 soc-board.vercel.app)에서는 이전 버전 기록(soc-real-v1)을 찾지 못했어요. 12월 8일·9일에 사이트를 열었던 브라우저에서 확인해 주세요.' }));
    if (leg.length) node.append(el('h3', { text: '이 브라우저에 남아 있는 기존 기록 (읽기 전용)' }), table(['날짜', '값', '원천 시각', '조회 시각'], leg.map((r) => [r.day, r.value + ' 건', fmt(r.sourceTime), fmt(r.fetched)])));
    if (justFetched) {
      const st = liveStatus, h = headline();
      node.prepend(el('h3', { text: '방금 조회한 결과' }),
        el('p', {}, st ? el('span', { class: 'chip ' + st.freshness, text: st.freshness + ' · ' + st.error_code }) : '', ' ',
          el('b', { text: h ? h.value + ' 건' : '—' }), ' · 조회 시각 ' + fmt(h && h.fetched) + ' · 출처 시각 ' + fmt(h && h.source)),
        st && st.freshness === 'stale' ? el('p', { class: 'st-stale', text: '안내: ' + (liveError || T.ERROR_TEXT[st.error_code]) + ' 저장된 값은 그대로 두었어요.' })
          : el('p', { class: 'note', text: '저장: ' + storage }),
        el('h3', { text: '저장된 일별 내역' }));
    }
    openDialog(justFetched ? '내역 조회 — 방금 조회 결과와 일별 내역' : '최근 이력 — 전체 보기', node);
  }

  $('openEvidence').addEventListener('click', async () => {
    const node = el('div', {});
    const j = lastLive;
    if (!j || !j.reading) {
      node.append(el('p', { text: liveStatus ? '이번 조회는 실패했습니다: stale · ' + liveStatus.error_code + ' — ' + (liveError || '') : '아직 조회 결과가 없습니다.' }));
    } else {
      const shown = String(headline().value);
      const rawCount = Array.isArray(j.raw.incidents) ? j.raw.incidents.length : 'X';
      const today = rows.find((r) => r.record_date === j.reading.record_date);
      const checks = [
        ['원자료 incidents 개수', rawCount],
        ['정규화 값 normalized_value', j.reading.normalized_value + ' ' + j.reading.unit],
        ['오늘 저장값 (' + j.reading.record_date + ')', today ? today.normalized_value + ' ' + today.unit + (today.locked ? ' 🔒 원본 보호' : '') : '저장 안 함'],
        ['화면 표시값', shown + ' 건']
      ];
      const same = String(rawCount) === String(j.reading.normalized_value) && String(j.reading.normalized_value) === shown && (!today || today.normalized_value === j.reading.normalized_value);
      node.append(el('h3', { text: '원자료 · 저장값 · 화면값 대조' }), table(['항목', '값'], checks),
        el('p', { class: same ? 'ok' : 'ng', text: same ? '✓ 세 값이 일치합니다.' : '△ 값이 다릅니다 — 오늘 날짜가 보호된 원본 날짜이면 저장값은 바뀌지 않습니다.' }),
        el('p', { class: 'note', text: '출처 시각(page.updated_at) ' + fmt(j.reading.source_time) + ' · 조회 시각 ' + fmt(j.reading.fetched_at) + ' · 기준 시간대 ' + j.reading.record_timezone + ' · 저장 처리: ' + (j.persisted && j.persisted.reason) }),
        el('h3', { text: '수신 응답 (원자료, incident id·상태)' }), el('pre', { text: JSON.stringify(j.raw, null, 2) }),
        el('h3', { text: '정규화 값 (live·replay 공통 형식)' }), el('pre', { text: JSON.stringify(j.reading, null, 2) }));
      if (today) {
        try {
          const full = await getJSON('/api/records?date=' + today.record_date);
          node.append(el('h3', { text: '저장된 일별 행' }), el('pre', { text: JSON.stringify(full.row, null, 2) }));
        } catch (_) {}
      }
    }
    node.append(el('p', {}, el('a', { href: T.LIVE.source_url, target: '_blank', rel: 'noopener noreferrer', text: '공식 원자료 열기 ↗' })));
    openDialog('수신 응답 · 정규화 값 · 화면값 대조', node);
  });

  /* ---------------- 실험실: 공식 fixture 재생 ---------------- */
  const fixtures = {};
  async function fixture(id) {
    if (!fixtures[id]) fixtures[id] = await getJSON('/official-fixtures/fixtures/' + T.FIXTURE_FILES[id]);
    return fixtures[id];
  }
  let sim = T.emptyState(), simLog = [];
  const LAB = [
    { label: '느림', cls: '', id: 'T04-TIMEOUT', svg: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l3 2M10 2h4"/>' },
    { label: '401/403', cls: 'purple', id: 'T04-AUTH-401', svg: '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3"/>' },
    { label: '429', cls: 'purple', id: 'T04-RATE-429', svg: '<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v6c0 1.7 3.6 3 8 3s8-1.3 8-3V5M4 11v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6"/>' },
    { label: '오프라인', cls: 'red', id: 'T04-OFFLINE', svg: '<path d="M2 8.5a15 15 0 0 1 20 0M5 12a10 10 0 0 1 14 0M8.5 15.5a5 5 0 0 1 7 0M12 19h.01M3 3l18 18"/>' },
    { label: '형식 변경', cls: 'teal', id: 'T04-SCHEMA-BREAK', svg: '<path d="M6 3h9l4 4v14H6zM14 3v5h5M9 12h7M9 16h7"/>' },
    { label: '복구', cls: 'green', id: 'T04-RECOVER-D2', svg: '<path d="M14.5 6.5a4 4 0 0 0-5.3 5.3L3 18l3 3 6.2-6.2a4 4 0 0 0 5.3-5.3l-2.6 2.6-2.4-.6-.6-2.4z"/>' }
  ];
  for (const b of LAB) {
    const btn = el('button', { type: 'button', class: 'control ' + b.cls, 'aria-label': b.label + ' 합성 시험 재생 (' + b.id + ')' });
    btn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true">' + b.svg + '</svg>';
    btn.append(el('span', { text: b.label }));
    btn.addEventListener('click', () => (b.id === 'T04-RECOVER-D2' ? runRecovery(btn) : runFailure(b.id, btn)));
    $('tests').append(btn);
  }
  let labBusy = false;
  async function play(ids, view) {
    for (const id of ids) {
      const fx = await fixture(id);
      view && view.progress(id);
      const before = T.clone(sim);
      sim = await T.runFixture(sim, fx);
      const chk = T.checkExpected(sim, fx.expected);
      simLog.push({ id, status: sim.status, rows: sim.daily_readings.length, value: T.lastGood(sim) && T.lastGood(sim).normalized_value, ok: chk.ok, problems: chk.problems, newRow: sim.daily_readings.length > before.daily_readings.length });
    }
  }
  async function guarded(btn, fn) {
    if (labBusy) return; labBusy = true;
    btn && btn.setAttribute('aria-busy', 'true');
    try { await fn(); } catch (e) { openDialog('합성 시험 오류', el('p', { class: 'ng', text: '공식 시험 자료를 불러오지 못했습니다: ' + e.message })); }
    finally { labBusy = false; btn && btn.removeAttribute('aria-busy'); }
  }
  function waitingView(title) {
    const p = el('p', { class: 'note', text: '재생 준비 중…' });
    openDialog(title, el('div', {}, p));
    return { progress: (id) => { p.textContent = id + ' 재생 중… (느린 응답은 제한 시간 1.5초까지 기다립니다)'; } };
  }
  function reset() { sim = T.emptyState(); simLog = []; }
  async function runFailure(id, btn) {
    await guarded(btn, async () => {
      reset();
      const v = waitingView('장애 시뮬레이션 — ' + id);
      await play([...T.SEQUENCES.baseline, id], v);
      showSim('장애 시뮬레이션 — ' + id);
    });
  }
  async function runRecovery(btn) {
    await guarded(btn, async () => {
      const v = waitingView('복구 시험 — T04-TIMEOUT 뒤 다시 시도');
      if (!(sim.status && sim.status.freshness === 'stale')) { reset(); await play(['T04-NORMAL-D1-A', 'T04-NORMAL-D1-B', 'T04-TIMEOUT'], v); }
      await play(['T04-RECOVER-D2'], v);
      showSim('복구 결과 — T04-RECOVER-D2');
    });
  }
  async function runSeq(ids, title, btn) { await guarded(btn, async () => { reset(); const v = waitingView(title); await play(ids, v); showSim(title); }); }

  const SCEN = {
    timeout: ['느림 (응답 지연)', '외부 상태 API가 제한 시간(1.5초) 안에 답하지 않는 상황이에요. 새 값을 저장하지 않고 마지막 정상값을 그대로 지킵니다.'],
    auth: ['401 / 403 (접근 거절)', '외부 데이터 원천이 접근을 거절한 상황이에요. 이 사이트 로그인과는 무관하며, 역시 마지막 정상값을 지킵니다.'],
    rate_limit: ['429 (호출 제한)', '너무 자주 불러 외부 원천이 잠시 막은 상황이에요. 안내된 시간만큼 기다렸다가 다시 시도하면 됩니다.'],
    offline: ['오프라인 (연결 끊김)', '네트워크가 끊겨 아예 연결되지 않는 상황이에요. 화면은 마지막 정상값을 유지합니다.'],
    schema_error: ['형식 변경 (구조 바뀜)', '외부 응답의 구조가 바뀌어 값을 읽을 수 없는 상황이에요. 잘못된 값을 저장하지 않고 건너뜁니다.'],
    none: ['정상 수신', '값을 정상적으로 받아 일별 기록으로 저장한 상태예요. 「복구」 버튼은 장애 뒤 다시 정상이 되는 과정을 보여줍니다.']
  };
  function showSim(title) {
    const st = sim.status || { freshness: '—', error_code: '—' };
    const lg = T.lastGood(sim);
    const stale = st.freshness === 'stale';
    const node = el('div', {});
    const sc = SCEN[st.error_code] || SCEN.none;
    node.append(el('div', { class: 'scen' }, el('b', { text: '이 시험: ' + sc[0] }), el('span', { text: sc[1] })));
    node.append(el('p', {},
      el('span', { class: 'chip ' + (stale ? 'stale' : 'fresh'), text: st.freshness }), ' ',
      el('span', { class: 'chip ' + (st.error_code === 'none' ? 'none' : 'code'), text: 'error_code: ' + st.error_code })));
    node.append(el('p', {}, '마지막 정상값 ', el('span', { class: 'big', text: lg ? lg.normalized_value + ' ' + lg.unit : '—' }), stale ? el('span', { class: 'chip stale', text: ' 오래된 값 ' }) : null, ' · 일별 행 ' + sim.daily_readings.length + '건'));
    if (stale) {
      const ra = sim.last_run && sim.last_run.retry_after_seconds;
      node.append(el('p', { class: 'st-stale', text: '안내: ' + T.ERROR_TEXT[st.error_code] + (ra ? ' (Retry-After ' + ra + '초)' : '') }));
      node.append(el('div', { class: 'row' }, el('button', { type: 'button', class: 'dbtn primary', text: '↻ 다시 시도 (T04-RECOVER-D2)', onclick: (e) => runRecovery(e.target) })));
    }
    if (sim.last_comparison && sim.last_comparison.state === 'comparable') node.append(el('p', { text: '전일 대비: ' + (sim.last_comparison.signed > 0 ? '+' : '') + sim.last_comparison.signed + ' ' + sim.last_comparison.unit + ' (저장된 두 값으로 재계산)' }));
    node.append(el('h3', { text: '합성 일별 기록 (실제 기록과 분리)' }),
      el('p', { class: 'note', text: '날짜별로 저장된 값이에요. 같은 날은 한 줄로 갱신되고 다음 날은 새 줄이 생겨요. 위의 「전일 대비」는 이 표의 마지막 두 날짜 값의 차이예요.' }),
      table(['record_id', 'record_date', '값', '처음 / 마지막 조회'], sim.daily_readings.map((r) => [r.record_id, r.record_date, r.normalized_value + ' ' + r.unit, fmt(r.first_fetched_at) + ' / ' + fmt(r.last_fetched_at)])));
    node.append(el('h3', { text: '재생 순서와 공식 기대값 대조' }),
      el('p', { class: 'note', text: '일종의 채점표예요. 넣은 상황마다 나온 결과가 과제에서 정해 준 정답(기대값)과 같은지 한 줄씩 확인해요. 「기대값 일치」가 모두 ✓이면 규칙대로 동작한 거예요.' }),
      table(['fixture', '결과', '행', '저장값', '기대값 일치'], simLog.map((l) => [l.id, l.status.freshness + ' / ' + l.status.error_code + (l.newRow ? ' · 새 행' : ''), l.rows, l.value, l.ok ? el('span', { class: 'ok', text: '✓' }) : el('span', { class: 'ng', text: '✗ ' + l.problems.join(', ') })])));
    node.append(el('h3', { text: '직접 더 해 보기' }),
      el('p', { class: 'note', text: '정상 저장 시험 = 날짜별로 제대로 저장되는지(같은 날 1줄→다음 날 새 줄) · 같은 날 3회 = 같은 날 여러 번 받아도 한 줄로만 갱신되는지 · 합성 초기화 = 쌓인 연습값을 비우기(실제 기록엔 영향 없음).' }));
    node.append(el('div', { class: 'row' },
      el('button', { type: 'button', class: 'dbtn', text: '정상 저장 시험 (D1-A → D1-B → D2)', onclick: (e) => runSeq(T.SEQUENCES.success, '정상·일별 저장 시험', e.target) }),
      el('button', { type: 'button', class: 'dbtn', text: '같은 날 3회 성공 시험', onclick: (e) => runSeq(T.SEQUENCES.same_day_three, '같은 날 3회 성공 시험', e.target) }),
      el('button', { type: 'button', class: 'dbtn', text: '합성 초기화', onclick: () => { reset(); showSim('합성 초기화 완료'); } })));
    node.append(el('p', { class: 'note', text: '공식 공개 시험 자료(계약 1.1.0)의 합성 값만 사용합니다. 실제 Cloudflare 기록·공용 저장소에는 아무것도 쓰지 않습니다. 실제 조회와 같은 정규화·저장 함수(t04-core.js)를 씁니다.' }));
    openDialog(title, node);
  }

  /* ---------------- 상단 카드: 누르면 설명 팝업 ---------------- */
  function svcTable(filter) {
    const list = SERVICES.map((s, i) => ({ s, v: svc[i] })).filter(filter || (() => true));
    if (!list.length) return el('p', { class: 'note', text: '해당하는 서비스가 없어요.' });
    return table(['서비스', '공식 상태', '설명', '출처 시각'], list.map(({ s, v }) => [
      el('a', { href: s.url, target: '_blank', rel: 'noopener noreferrer', text: s.name + ' ↗' }),
      el('span', { class: v.state === 'good' ? 'ok' : v.state === 'muted' ? 'note' : 'ng', text: v.label }), v.desc || '—', fmt(v.updated)]));
  }
  function incidentsTable(onlyMonitoring) {
    const inc = live && live.raw && Array.isArray(live.raw.incidents) ? live.raw.incidents : null;
    if (!inc) return el('p', { class: 'note', text: '아직 실제 조회 결과가 없어요. 「내역 조회」를 눌러 주세요.' });
    const list = onlyMonitoring ? inc.filter((x) => x.status === 'monitoring') : inc;
    if (!list.length) return el('p', { class: 'note', text: onlyMonitoring ? '지금 조치 후 모니터링 단계인 장애는 없어요.' : '지금 미해결 장애가 없어요.' });
    const ko = { investigating: '원인 조사 중', identified: '원인 확인', monitoring: '조치 후 모니터링', update: '업데이트' };
    return table(['장애 ID', '진행 단계'], list.map((x) => [x.id, (ko[x.status] || x.status) + ' (' + x.status + ')']));
  }
  const srcNote = (t) => el('p', { class: 'note', text: t });
  const CARD_INFO = [
    { title: '보안관제센터 (Security Operations Center)', body: () => {
      const unk = svc.filter((x) => x.state === 'muted').length;
      return [el('p', { text: '「나만 안 되는 거야?」는 자주 쓰는 온라인 서비스가 지금 정말 장애인지, 공식 상태 페이지의 공개 데이터로 확인하는 정보판이에요.' }),
        el('p', {}, '미확인 ', el('b', { text: unk + '곳' }), ' — 공식 상태를 아직 받지 못했거나 받기에 실패한 서비스 수예요.'),
        svcTable(), srcNote('데이터: ' + SERVICES.map((s) => s.name).join(' · ') + ' 공식 상태 (/api/v2/status.json, 카카오는 공식 상태 API). 로그인·개인정보 없이 누구나 볼 수 있는 공개 정보예요.')];
    } },
    { title: '신규 이벤트 — Cloudflare 미해결 장애', body: () => {
      const h = headline();
      return [el('p', {}, '지금 값 ', el('b', { text: h ? h.value + ' 건' : '—' }), liveStatus ? ' · ' + liveStatus.freshness + ' / ' + liveStatus.error_code : ''),
        el('p', { text: 'Cloudflare 공식 상태 페이지에 아직 해결되지 않은 장애(incident)가 몇 건 올라와 있는지 세어요. 이 과제의 실제 관측값이며, 하루에 한 행씩 공용 저장소에 저장돼요.' }),
        incidentsTable(false),
        srcNote('원천: ' + T.LIVE.source_url + ' · 값 = incidents 개수 · 단위 건 · 기준 시간대 Asia/Seoul · 출처 시각 ' + fmt(h && h.source) + ' · 조회 시각 ' + fmt(h && h.fetched))];
    } },
    { title: '위험 이벤트 — 주의가 필요한 서비스', body: () => [
      el('p', { text: SERVICES.length + '개 서비스 중 공식 상태가 「일부 지연·점검 중·일부 장애·중대 장애」인 곳의 수예요. 정상이 아닌 곳을 모두 세요.' }),
      svcTable((x) => x.v.state === 'warn' || x.v.state === 'bad'),
      srcNote('공식 표시값(indicator) 기준: minor·maintenance → 주의, major·critical → 장애')] },
    { title: '고위험 알림 — 장애 중인 서비스', body: () => [
      el('p', { text: SERVICES.length + '개 서비스 중 공식 상태가 「일부 장애(major)」 또는 「중대 장애(critical)」인 곳만 세요. 위험 이벤트 가운데 더 심각한 경우예요.' }),
      svcTable((x) => x.v.state === 'bad')] },
    { title: '조치 완료 — 조치 후 모니터링 단계', body: () => [
      el('p', { text: 'Cloudflare 미해결 장애 가운데, 조치를 마치고 정상인지 지켜보는 「monitoring」 단계에 있는 건수예요. 완전히 해결되면 미해결 목록에서 빠져요.' }),
      incidentsTable(true)] },
    { title: '가용성 — 정상 서비스 비율', body: () => {
      const good = svc.filter((x) => x.state === 'good').length;
      return [el('p', {}, SERVICES.length + '개 서비스 중 공식 상태가 정상인 곳 ', el('b', { text: good + '곳' }), ' → ', el('b', { text: Math.round(good / SERVICES.length * 100) + '%' })),
        el('p', { class: 'note', text: '계산: 정상 서비스 수 ÷ ' + SERVICES.length + ' × 100. 공식 상태 페이지의 「가동률(uptime)」 수치가 아니라, 지금 이 순간 정상인 서비스의 비율이에요.' }),
        svcTable()];
    } },
    { title: '서비스 현황 — 정상 / 주의', body: () => [
      el('p', { text: SERVICES.length + '개 서비스를 정상과 주의(지연·점검·장애)로 나눈 개수예요. 아래에서 서비스마다 공식 상태와 설명을 볼 수 있어요.' }), svcTable()] },
    { title: '운영자 · 센터장 — 지금 데이터 상태', body: () => {
      const st = liveStatus;
      return [el('p', {}, '지금 상태 ', st ? el('span', { class: 'chip ' + st.freshness, text: st.freshness + ' · ' + st.error_code }) : '조회 중'),
        el('p', { text: '「정상 운영」은 방금 공식 원천에서 값을 제대로 받아 온 상태(fresh)예요. 「오래된 값」은 이번 조회가 실패해서, 마지막으로 받은 정상값을 그대로 보여 주는 상태(stale)예요. 실패해도 저장된 값은 지우지 않아요.' }),
        st && st.freshness === 'stale' ? el('p', { class: 'st-stale', text: '안내: ' + (liveError || T.ERROR_TEXT[st.error_code]) }) : null,
        srcNote('오른쪽 「내역 조회」를 누르면 지금 다시 조회하고, 그 결과와 저장된 일별 내역을 보여 줘요. 실패 상황은 아래 「장애 시뮬레이션」에서 공식 시험 자료로 직접 재현해 볼 수 있어요.')];
    } }
  ];
  document.querySelectorAll('.top > .card').forEach((card, i) => {
    const info = CARD_INFO[i]; if (!info) return;
    card.classList.add('clickable');
    card.setAttribute('role', 'button'); card.setAttribute('tabindex', '0');
    card.setAttribute('aria-label', info.title + ' — 설명 보기');
    const open = (e) => { if (e.target.closest('#refresh')) return; openDialog(info.title, el('div', {}, ...info.body().filter(Boolean))); };
    card.addEventListener('click', open);
    card.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && !e.target.closest('#refresh')) { e.preventDefault(); open(e); } });
  });

  /* ---------------- 시작 ---------------- */
  paintServices();
  paintLive();
  loadRecords().then(refreshLive);
  loadServices();
})();
