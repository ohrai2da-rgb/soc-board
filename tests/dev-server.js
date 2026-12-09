// 로컬 확인용 서버: public/ 정적 파일 + api/ 함수. 외부 원천과 저장소는 가짜로 대체한다(실제 기록에 영향 없음).
// 실행: node tests/dev-server.js [port] [mode]   mode = normal | fail
'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const port = Number(process.argv[2] || 4173);
const mode = process.argv[3] || 'normal';
process.env.BLOB_READ_WRITE_TOKEN = 'faketoken_local_dev_devstore';
const blobs = new Map();
const realFetch = global.fetch;
const seed = (p, v) => blobs.set(p, JSON.stringify(v));
// 로컬 화면 확인용 가짜 저장 행 (실제 값 아님)
const demoRow = (d, v, locked) => ({ record_id: 'live-cloudflare-unresolved-incidents-' + d, signal_id: 'cloudflare-unresolved-incidents', record_date: d, normalized_value: v, unit: '건', source_url: 'https://www.cloudflarestatus.com/api/v2/incidents/unresolved.json', source_time: d + 'T00:00:00.000Z', first_fetched_at: d + 'T01:00:00.000Z', last_fetched_at: d + 'T01:00:00.000Z', origin: locked ? 'browser-localStorage:soc-real-v1' : 'live', locked });
seed('t04/live/cloudflare-unresolved-incidents/index.json', { rows: [demoRow('2026-12-07', 2, false), demoRow('2026-12-08', 1, true)] });
global.fetch = async (url, opts = {}) => {
  const u = new URL(url);
  const res = (status, body, headers = {}) => new Response(JSON.stringify(body), { status, headers: Object.assign({ 'content-type': 'application/json' }, headers) });
  if (u.hostname === 'www.cloudflarestatus.com') {
    if (mode === 'fail') return res(429, { m: 'x' }, { 'retry-after': '60' });
    return res(200, { page: { updated_at: new Date(Date.now() - 600000).toISOString() }, incidents: [{ id: 'demo1', status: 'investigating' }] });
  }
  if (u.hostname.endsWith('.private.blob.vercel-storage.com')) { const p = u.pathname.slice(1); return blobs.has(p) ? res(200, JSON.parse(blobs.get(p))) : res(404, {}); }
  if (u.hostname === 'vercel.com') { blobs.set(u.searchParams.get('pathname'), opts.body); return res(200, {}); }
  if (u.hostname === 'api-status.kakao.com') {
    return res(200, { updatedAt: new Date().toISOString(), statuses: [{ productId: 'login', productName: '카카오 로그인', status: 'GREEN' }, { productId: 'talk-message', productName: '카카오톡 메시지', status: 'GREEN' }] });
  }
  if (/status/.test(u.hostname)) {
    const ind = u.hostname.includes('cloudflare') ? 'minor' : 'none';
    return res(200, { page: { updated_at: new Date().toISOString() }, status: { indicator: ind, description: ind === 'none' ? 'All Systems Operational' : 'Minor Service Outage' } });
  }
  return realFetch(url, opts);
};
const handlers = { '/api/status': require('../api/status.js'), '/api/live': require('../api/live.js'), '/api/records': require('../api/records.js') };
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.md': 'text/markdown' };
http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x');
  const h = handlers[u.pathname];
  if (h) {
    req.query = Object.fromEntries(u.searchParams);
    res.status = (c) => { res.statusCode = c; return res; };
    res.json = (b) => { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(b)); };
    return h(req, res);
  }
  const f = path.join(__dirname, '..', 'public', u.pathname === '/' ? 'index.html' : decodeURIComponent(u.pathname));
  if (!f.startsWith(path.join(__dirname, '..', 'public')) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.statusCode = 404; return res.end('not found'); }
  res.setHeader('content-type', types[path.extname(f)] || 'application/octet-stream');
  fs.createReadStream(f).pipe(res);
}).listen(port, () => console.log('dev server on ' + port + ' mode=' + mode));
