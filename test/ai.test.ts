import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { checkKey, writeCopy } from '../src/server/ai.ts';

const real = globalThis.fetch;
afterEach(() => { globalThis.fetch = real; });

const row = { title: '사아 커플룩', meta: 'Couple / ~41%', url: 'https://a.com' };
const page = { text: '본문 내용', image: '', failed: '' };
const old = [{ id: '1', title: '과거 ~85%', body: '가\n나', at: 1, from: 'moved' as const }];
let sent: any;
const reply = (out: object) => {
  globalThis.fetch = async (url, init) => {
    sent = { url, headers: init!.headers, body: JSON.parse(String(init!.body)) };
    return Response.json({ candidates: [{ content: { parts: [{ text: '생각', thought: true }, { text: JSON.stringify(out) }] } }] });
  };
};

test('제목 1줄과 본문 2줄을 만들고, 키는 주소에 넣지 않는다', async () => {
  reply({ title: '1. 사아 ~41%', body1: '첫\n줄', body2: '둘째 줄', conflict: '' });
  const r = await writeCopy({ row, fresh: true, pasted: '', previous: null }, page, old, 'gemini', 'SECRET');
  assert.deepEqual(r, { title: '사아 ~41%', body: '첫 줄\n둘째 줄', pageFailed: '', warnings: [] });
  assert.ok(!String(sent.url).includes('SECRET'));
  assert.match(sent.body.contents[0].parts[0].text, /링크: https:\/\/a\.com/);
  assert.match(sent.body.contents[0].parts[0].text, /과거 ~85%[\s\S]*~41%[\s\S]*본문 내용/);
});

test('과거 문안에서 새어 나온 할인율과 혜택 차이를 경고한다', async () => {
  reply({ title: '사아 ~85%', body1: '가', body2: '나', conflict: '페이지는 35%입니다.' });
  const r = await writeCopy({ row, fresh: true, pasted: '', previous: null }, page, old, 'gemini', 'k');
  assert.equal(r.warnings.length, 2);
  assert.match(r.warnings[1], /85/);
});

test('페이지를 못 읽으면 표시하고, 직접 붙여넣으면 그 글을 쓴다', async () => {
  reply({ title: '사아', body1: '가', body2: '나', conflict: '' });
  const failed = { text: '', image: '', failed: '접속 실패' };
  assert.equal((await writeCopy({ row, fresh: true, pasted: '', previous: null }, failed, old, 'gemini', 'k')).pageFailed, '접속 실패');
  assert.equal((await writeCopy({ row, fresh: false, pasted: '붙인 글', previous: null }, failed, old, 'gemini', 'k')).pageFailed, '');
  assert.match(sent.body.contents[0].parts[0].text, /붙인 글/);
});

test('잘못된 키는 알아볼 수 있는 말로 알려준다', async () => {
  globalThis.fetch = async () => Response.json({ error: { message: 'API key not valid.' } }, { status: 400 });
  await assert.rejects(checkKey('gemini', 'x'), /키가 올바르지 않습니다/);
});

test('GPT에도 같은 지침과 화면을 보내고 답을 읽는다', async () => {
  globalThis.fetch = async (url, init) => {
    sent = { url, headers: init!.headers, body: JSON.parse(String(init!.body)) };
    const text = JSON.stringify({ title: '사아 ~41%', body1: '가', body2: '나', conflict: '' });
    return Response.json({ output: [{ type: 'reasoning' }, { type: 'message', content: [{ type: 'output_text', text }] }] });
  };
  const r = await writeCopy({ row, fresh: true, pasted: '', previous: null }, { ...page, image: 'QUJD' }, old, 'gpt', 'SECRET');
  assert.equal(r.title, '사아 ~41%');
  assert.equal(sent.url, 'https://api.openai.com/v1/responses');
  assert.equal(sent.headers.authorization, 'Bearer SECRET');
  assert.equal(sent.body.input[1].content[1].image_url, 'data:image/jpeg;base64,QUJD');
  assert.equal(sent.body.text.format.schema.additionalProperties, false);
});

test('GPT가 답을 거절하거나 크레딧이 없으면 이유를 알려준다', async () => {
  const run = () => writeCopy({ row, fresh: true, pasted: '', previous: null }, page, old, 'gpt', 'k');
  globalThis.fetch = async () => Response.json({ output: [{ type: 'message', content: [{ type: 'refusal', refusal: 'no' }] }] });
  await assert.rejects(run(), /GPT가 문안을 만들지 못했습니다/);
  globalThis.fetch = async () => Response.json({ error: { type: 'insufficient_quota', code: 'credit_balance_exhausted' } }, { status: 429 });
  await assert.rejects(run(), /크레딧/);
});
