import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export type Page = { text: string; image: string; failed: string };

const { ProgramFiles = '', 'ProgramFiles(x86)': x86 = '', LOCALAPPDATA = '' } = process.env;
export const browserPath = [x86, ProgramFiles, LOCALAPPDATA]
  .flatMap((d) => [join(d, 'Microsoft/Edge/Application/msedge.exe'), join(d, 'Google/Chrome/Application/chrome.exe')])
  .find((p) => existsSync(p));

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const fail = (failed: string): Page => ({ text: '', image: '', failed });

// 메뉴에는 다른 기획전의 할인율이 섞여 있어 숨긴 뒤 본문만 읽는다.
const READ = `(() => {
  const css = 'header,nav,footer,aside,.header-wrap,.modal_wrap,.loading_wrap';
  document.querySelectorAll(css).forEach((e) => e.style.setProperty('display', 'none', 'important'));
  return JSON.stringify({
    text: document.body.innerText.replace(/[ \\t]+/g, ' ').replace(/\\s*\\n\\s*/g, '\\n').trim(),
    images: [...document.images].filter((i) => i.naturalWidth >= 300 && i.getBoundingClientRect().width >= 200).length,
    height: document.documentElement.scrollHeight,
  });
})()`;

type Send = (method: string, params?: object, sessionId?: string) => Promise<any>;

async function connect(url: string): Promise<{ send: Send; close: () => void }> {
  const ws = new WebSocket(url);
  await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = () => no(new Error('브라우저 연결 실패')); });
  const waiting = new Map<number, { ok: (v: any) => void; no: (e: Error) => void }>();
  let id = 0;
  ws.onmessage = (e) => {
    const m = JSON.parse(String(e.data));
    const w = waiting.get(m.id);
    if (!w) return;
    waiting.delete(m.id);
    if (m.error) w.no(new Error(m.error.message)); else w.ok(m.result);
  };
  ws.onclose = () => waiting.forEach((w) => w.no(new Error('브라우저가 종료되었습니다.')));
  return {
    close: () => ws.close(),
    send: (method, params = {}, sessionId) => new Promise((ok, no) => {
      waiting.set(++id, { ok, no });
      ws.send(JSON.stringify({ id, method, params, sessionId }));
    }),
  };
}

/** PC에 설치된 엣지(없으면 크롬)로 페이지를 열어 본문 글과 화면을 가져온다. */
async function open(url: string): Promise<Page> {
  if (!browserPath) return fail('엣지나 크롬을 찾지 못했습니다.');
  const profile = await mkdtemp(join(tmpdir(), 'kakao-copy-'));
  const proc = spawn(browserPath, [
    '--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`,
    '--no-first-run', '--no-default-browser-check', '--mute-audio', 'about:blank',
  ], { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] });
  const exited = new Promise((r) => { proc.on('close', r); proc.on('error', r); });
  const limit = setTimeout(() => proc.kill(), 60_000);
  try {
    const endpoint = await new Promise<string>((ok, no) => {
      let log = '';
      proc.stderr.on('data', (d) => {
        log += d;
        const m = log.match(/DevTools listening on (ws:\S+)/);
        if (m) ok(m[1]);
      });
      exited.then(() => no(new Error('브라우저를 실행하지 못했습니다.')));
    });
    const { send, close } = await connect(endpoint);
    const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    const run = async (expression: string) =>
      (await send('Runtime.evaluate', { expression, returnByValue: true }, sessionId)).result.value;
    await send('Emulation.setDeviceMetricsOverride', { width: 800, height: 1200, deviceScaleFactor: 1, mobile: false }, sessionId);

    const { errorText } = await send('Page.navigate', { url }, sessionId);
    if (errorText) throw new Error(errorText);

    // 나중에 채워지는 내용을 기다린다. 두 번 연속 그대로면 다 나온 것으로 본다.
    let page = { text: '', images: 0, height: 0 };
    let same = 0;
    for (let i = 0; i < 12 && same < 2; i++) {
      await sleep(1000);
      const raw = await run(`document.readyState === 'loading' || !document.body ? '' : (scrollBy(0, 1200), ${READ})`);
      if (!raw) continue;
      const next = JSON.parse(raw);
      const enough = next.text.length >= 100 || next.images > 0;
      same = enough && next.text === page.text && next.images === page.images ? same + 1 : 0;
      page = next;
    }

    let image = '';
    if (page.images) {
      await run('scrollTo(0, 0)');
      const clip = { x: 0, y: 0, width: 800, height: Math.min(page.height, 6000), scale: 1 };
      image = (await send('Page.captureScreenshot', { format: 'jpeg', quality: 60, clip, captureBeyondViewport: true }, sessionId)).data;
    }
    await send('Browser.close').catch(() => {});
    close();
    if (page.text.length < 100 && !page.images) return fail('페이지에 기획전 내용이 없습니다. 종료되었거나 아직 열리지 않은 기획전일 수 있습니다.');
    return { text: page.text.slice(0, 12_000), image, failed: '' };
  } finally {
    clearTimeout(limit);
    proc.kill();
    await exited;
    await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }).catch(() => {});
  }
}

const cache = new Map<string, Page>();
let queue: Promise<unknown> = Promise.resolve();

/** 링크는 하나씩 차례로 열고, 접속에 실패하면 두 번까지만 다시 시도한다. fresh가 아니면 다시 접속하지 않는다. */
export function getPage(url: string, fresh: boolean): Promise<Page> {
  const job = queue.then(async () => {
    const old = cache.get(url);
    if (old && !fresh) return old;
    let page = fail('');
    for (let i = 0; i < 3; i++) {
      if (i) await sleep(2000);
      try {
        page = await open(url);
        break;
      } catch (e) {
        page = fail(`페이지에 접속하지 못했습니다. (이유: ${(e as Error).message.replace('net::', '')})`);
      }
    }
    cache.set(url, page);
    return page;
  });
  queue = job;
  return job;
}
