// 초대장(index.html)을 내려주고, 참석 응답을 Google Sheets API 로 시트에 한 줄씩 쌓는 서버.
// 외부 패키지 없음. 설정 방법은 README.md 참고.
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const SCOPE = 'https://www.googleapis.com/auth/spreadsheets';
const HEADER = ['받은 시각', '구분', '이름', '회사·아이템', '학번', 'TMI'];

function loadConfig(env) {
  const raw = env.GOOGLE_CREDENTIALS_JSON ||
    (env.GOOGLE_APPLICATION_CREDENTIALS && fs.readFileSync(env.GOOGLE_APPLICATION_CREDENTIALS, 'utf8'));
  if (!env.SHEET_ID) throw new Error('SHEET_ID 환경 변수가 없습니다.');
  if (!raw) throw new Error('GOOGLE_APPLICATION_CREDENTIALS(키 파일 경로) 또는 GOOGLE_CREDENTIALS_JSON 환경 변수가 없습니다.');
  return { sheetId: env.SHEET_ID, tab: env.SHEET_TAB || '', key: JSON.parse(raw) };
}

// 서비스 계정 JWT 로 토큰을 받아 spreadsheets.values.append 를 호출한다.
function createSheets({ sheetId, tab, key }, request = fetch) {
  let token = null, expires = 0, headerReady = null;
  const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');

  async function accessToken() {
    const now = Math.floor(Date.now() / 1000);
    if (token && now < expires - 60) return token;
    const unsigned = b64({ alg: 'RS256', typ: 'JWT' }) + '.' +
      b64({ iss: key.client_email, scope: SCOPE, aud: TOKEN_URL, iat: now, exp: now + 3600 });
    const signature = crypto.sign('RSA-SHA256', Buffer.from(unsigned), key.private_key).toString('base64url');
    const res = await request(TOKEN_URL, {
      method: 'POST',
      body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${unsigned}.${signature}` }),
      signal: AbortSignal.timeout(10000)
    });
    const data = await res.json();
    if (!res.ok) throw new Error(`토큰 발급 실패 ${res.status}: ${data.error_description || data.error}`);
    token = data.access_token;
    expires = now + data.expires_in;
    return token;
  }

  // SHEET_TAB 을 비우면 첫 번째 탭에 쓴다
  const range = a1 => encodeURIComponent(tab ? `'${tab.replace(/'/g, "''")}'!${a1}` : a1);

  async function call(target, init = {}) {
    const res = await request(`https://sheets.googleapis.com/v4/spreadsheets/${sheetId}/values/${target}`, {
      ...init,
      headers: { Authorization: `Bearer ${await accessToken()}`, 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(10000)
    });
    const data = await res.json();
    if (!res.ok) throw new Error(`Sheets API ${res.status}: ${data.error && data.error.message}`);
    return data;
  }

  // RAW: 입력값이 수식이나 숫자로 바뀌지 않고 글자 그대로 저장된다
  const append = row => call(`${range('A1')}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`,
    { method: 'POST', body: JSON.stringify({ values: [row] }) });

  async function ensureHeader() {
    const first = await call(range('A1'));
    if (!first.values) await append(HEADER);
  }

  return async function addRow(row) {
    headerReady = headerReady || ensureHeader().catch(e => { headerReady = null; throw e; });
    await headerReady;
    await append(row);
  };
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', c => { size += c.length; if (size <= limit) chunks.push(c); });
    req.on('end', () => size > limit ? reject(new Error('too large')) : resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

// Vercel 은 본문을 미리 읽어 req.body 에 넣어 주고, 직접 실행할 때는 스트림에서 읽는다
async function readText(req, limit) {
  if (req.body === undefined) return readBody(req, limit);
  const text = typeof req.body === 'string' ? req.body : Buffer.isBuffer(req.body) ? req.body.toString('utf8') : JSON.stringify(req.body);
  if (Buffer.byteLength(text) > limit) throw new Error('too large');
  return text;
}

// 키나 파일 경로가 화면에 새지 않게, 어느 설정이 문제인지만 알려준다
function configStatus(env) {
  try { loadConfig(env); return { ok: true, message: 'configured' }; }
  catch (e) {
    const missing = /환경 변수가 없습니다/.test(e.message);
    return { ok: false, message: missing ? e.message : '서비스 계정 키(JSON)를 읽을 수 없습니다.' };
  }
}

function createHandler(addRow, env = process.env) {
  const page = path.join(__dirname, 'index.html');
  return async (req, res) => {
    const url = req.url.split('?')[0];
    const send = (code, body, type = 'text/plain; charset=utf-8') => {
      res.writeHead(code, { 'Content-Type': type, 'X-Content-Type-Options': 'nosniff' });
      res.end(body);
    };
    // 키 파일 같은 것이 새지 않게, 폴더 전체가 아니라 index.html 하나만 내려준다
    if (req.method === 'GET' && (url === '/' || url === '/index.html')) {
      return fs.readFile(page, (e, buf) => e ? send(500, 'page missing') : send(200, buf, 'text/html; charset=utf-8'));
    }
    if (req.method === 'GET' && url === '/healthz') return send(200, 'ok');
    if (req.method === 'GET' && url === '/api/rsvp') {
      const status = configStatus(env);
      return send(status.ok ? 200 : 503, status.message);
    }
    if (req.method !== 'POST' || url !== '/api/rsvp') return send(404, 'not found');

    let d;
    try { d = JSON.parse(await readText(req, 4096)); } catch (_) { return send(400, 'bad request'); }
    const text = v => (typeof v === 'string' ? v.trim().slice(0, 100) : '');
    if (!d || !['rsvp', 'cancel'].includes(d.type) || !text(d.name)) return send(400, 'bad request');

    const row = [
      new Date().toLocaleString('sv-SE', { timeZone: 'Asia/Seoul' }),
      d.type === 'cancel' ? '취소' : '참석',
      text(d.name), text(d.co), text(d.yr), text(d.tmi)
    ];
    try {
      await addRow(row);
      send(200, 'ok');
    } catch (e) {
      // 참석자 화면에는 이미 "확정"이 떠 있으므로, 나중에 옮겨 적을 수 있게 내용을 로그에 남긴다
      console.error('[rsvp] 시트 저장 실패:', e.message, JSON.stringify(row));
      // 밖으로는 어느 단계의 몇 번 오류인지만 보낸다
      const code = /^(Sheets API|토큰 발급 실패) \d+/.exec(e.message);
      send(502, code ? `sheet error: ${code[0]}` : 'sheet error: not configured');
    }
  };
}

const createServer = (addRow, env) => http.createServer(createHandler(addRow, env));

// 설정은 첫 접수 때 읽는다. 환경 변수가 없어도 페이지와 상태 확인은 뜬다
let sheetsWriter = null;
const handler = createHandler(row => {
  sheetsWriter = sheetsWriter || createSheets(loadConfig(process.env));
  return sheetsWriter(row);
});

if (require.main === module) {
  const config = loadConfig(process.env);
  const port = Number(process.env.PORT) || 8080;
  http.createServer(handler).listen(port, () => {
    console.log(`listening on ${port} (서비스 계정: ${config.key.client_email})`);
  });
}

module.exports = { handler, loadConfig, createSheets, createServer };
