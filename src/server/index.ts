import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import type { IncomingMessage } from 'node:http';
import html from '../../dist/web/index.html';
import { AI_NAME } from '../shared.ts';
import type { Provider, WriteRequest } from '../shared.ts';
import { browserPath, getPage } from './browser.ts';
import { UserError, checkKey, writeCopy } from './ai.ts';
import { addHistory, getProvider, getSettings, loadKey, readHistory, removeHistory, saveKey, setProvider } from './store.ts';

const PORT = Number(process.env.KAKAO_PORT ?? 47821);
const HOST = `127.0.0.1:${PORT}`;
const ORIGIN = `http://${HOST}`;

function openWindow() {
  if (process.env.KAKAO_NO_WINDOW) return;
  const [cmd, args] = browserPath
    ? [browserPath, [`--app=${ORIGIN}`, '--window-size=1320,960']]
    : ['explorer.exe', [ORIGIN]];
  spawn(cmd, args, { detached: true, stdio: 'ignore' }).unref();
}

async function readJson(req: IncomingMessage): Promise<any> {
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(c as Buffer);
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

const routes: Record<string, (body: any) => unknown> = {
  'GET /api/state': async () => ({ app: 'kakao-copy', settings: await getSettings(), history: readHistory() }),
  // 키를 비워 보내면 전에 저장한 키로 AI만 바꾼다.
  'POST /api/key': async ({ provider, key }: { provider: Provider; key: string }) => {
    if (!Object.hasOwn(AI_NAME, provider)) throw new UserError('지원하지 않는 AI입니다.');
    if (key.trim()) {
      await checkKey(provider, key.trim());
      await saveKey(provider, key.trim());
    } else if (!(await loadKey(provider))) throw new UserError('API 키를 입력해 주세요.');
    setProvider(provider);
    return getSettings();
  },
  'POST /api/write': async (body: WriteRequest) => {
    const provider = getProvider();
    const key = await loadKey(provider);
    if (!key) throw new UserError('API 키를 먼저 입력해 주세요.');
    const page = body.pasted ? { text: '', image: '', failed: '' } : await getPage(body.row.url, body.fresh);
    return writeCopy(body, page, readHistory(), provider, key);
  },
  'POST /api/history': ({ items }) => addHistory(items),
  'DELETE /api/history': ({ ids }) => removeHistory(ids),
};

// 창이 모두 닫히면 프로그램도 끝낸다. 새로고침은 곧바로 다시 연결되므로 잠시 기다린다.
let windows = 0;
let quit = setTimeout(() => process.exit(), 60_000);

const server = createServer(async (req, res) => {
  const send = (status: number, body: unknown) => {
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
    res.end(JSON.stringify(body));
  };
  // 다른 웹사이트가 이 서버를 부르지 못하게 막는다.
  if (req.headers.host !== HOST || (req.method !== 'GET' && req.headers.origin !== ORIGIN)) return send(403, { error: '허용되지 않은 요청입니다.' });

  if (req.url === '/') {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
    return res.end(html);
  }
  if (req.url === '/api/alive') {
    windows++;
    clearTimeout(quit);
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' });
    res.write(':\n\n');
    res.on('close', () => { if (--windows === 0) quit = setTimeout(() => process.exit(), 5000); });
    return;
  }
  const route = routes[`${req.method} ${req.url}`];
  if (!route) return send(404, { error: '없는 주소입니다.' });
  try {
    send(200, await route(req.method === 'GET' ? null : await readJson(req)));
  } catch (e) {
    send(e instanceof UserError ? 400 : 500, { error: e instanceof Error ? e.message : '알 수 없는 오류입니다.' });
  }
});

server.on('error', async (e: NodeJS.ErrnoException) => {
  if (e.code !== 'EADDRINUSE') throw e;
  // 이미 켜져 있으면 그 프로그램의 창만 새로 연다.
  const running = await fetch(`${ORIGIN}/api/state`).then((r) => r.json()).catch(() => null);
  const ours = running?.app === 'kakao-copy';
  if (ours) openWindow();
  setTimeout(() => process.exit(ours ? 0 : 1), 500);
});
server.listen(PORT, '127.0.0.1', openWindow);
