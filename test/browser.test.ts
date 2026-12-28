// 이 PC의 엣지로 테스트용 페이지를 열어 본다. 외부 사이트에는 접속하지 않는다.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { getPage } from '../src/server/browser.ts';

let hits = 0;
const LONG = '홀리데이 커플룩 최대 41% 혜택과 함께 만나보세요. '.repeat(6);
const server = createServer((req, res) => {
  if (req.url === '/favicon.ico') return res.writeHead(404).end();
  hits++;
  if (req.url === '/reset') return req.socket.destroy();
  const late = req.url === '/late' ? `<script>setTimeout(() => { document.querySelector('#app').textContent = ${JSON.stringify(LONG)} }, 2500)</script>` : '';
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
  res.end(`<body><header>다른 기획전 ~83%</header><div id="app"></div><footer>회사 정보</footer>${late}</body>`);
});
let base = '';
before(async () => {
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(() => { server.closeAllConnections(); server.close(); });

test('나중에 채워지는 내용을 읽고 메뉴는 뺀다. 재생성할 때는 다시 접속하지 않는다', async () => {
  const page = await getPage(base + '/late', true);
  assert.equal(page.failed, '');
  assert.match(page.text, /최대 41%/);
  assert.doesNotMatch(page.text, /83%|회사 정보/);
  const n = hits;
  await getPage(base + '/late', false);
  assert.equal(hits, n);
});

test('메뉴만 있는 페이지는 내용이 없다고 알린다', async () => {
  assert.match((await getPage(base + '/ended', true)).failed, /내용이 없습니다/);
});

test('접속이 끊기면 실패로 표시한다', async () => {
  assert.match((await getPage(base + '/reset', true)).failed, /접속하지 못했습니다.*ERR_/);
});
