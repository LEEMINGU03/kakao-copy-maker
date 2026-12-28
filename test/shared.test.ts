import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseCopies, parseRows, similarCopies, unknownNumbers } from '../src/shared.ts';
import type { HistoryItem } from '../src/shared.ts';

const PASTE = `기다렸던 겨울 세일, 드디어 입장!   Winter Sale / 24H Up to 30%      https://shop.example.com/event/1   
가나 운동화 RESTOCK   Restock / Best Item      https://shop.example.com/event/2   
다라 라이브 혜택   After Live / ~5% & 18%      https://shop.example.com/event/3   
마바 콘서트 굿즈 GET   Concert / 5,000 Coupon      https://shop.example.com/event/A4/view   
사아 홀리데이 커플룩   Couple LK 6 Ver / ~41%      https://shop.example.com/event/5   
여러 나라의 문구 아이템   Stationery Items / ~25% & 10%      https://shop.example.com/event/6`;

test('예시 6줄을 순서대로 구분한다', () => {
  const rows = parseRows(PASTE);
  assert.equal(rows.length, 6);
  assert.ok(rows.every((r) => !r.err));
  assert.deepEqual(rows[4], { n: 5, title: '사아 홀리데이 커플룩', meta: 'Couple LK 6 Ver / ~41%', url: 'https://shop.example.com/event/5', err: '' });
});

test('엑셀에서 복사한 탭 구분도 읽는다', () => {
  assert.equal(parseRows('제목 하나\tKey / ~10%\thttps://a.com/1')[0].meta, 'Key / ~10%');
});

test('탭으로 구분한 줄의 제목 칸이 비면 이유를 표시한다', () => {
  assert.match(parseRows('\t~10%\thttps://a.com')[0].err, /제목/);
  assert.equal(parseRows('  제목\t~10%\thttps://a.com')[0].title, '제목');
  assert.equal(parseRows('https://a.com\t제목\t~10%')[0].title, '제목');
});

test('링크 없는 줄과 7번째 줄은 이유를 표시한다', () => {
  assert.match(parseRows('링크 없는 제목')[0].err, /링크/);
  assert.match(parseRows(PASTE + '\n일곱   A   https://a.com')[6].err, /최대 6줄/);
});

test('기존 문안 여러 개를 나눈다', () => {
  const copies = parseCopies('1. 겨울 ~85%\n첫 줄\n둘째 줄\n\n\n2. [26FW] 가나\r\n가\r\n나\n3. 26FW 신상\n다');
  assert.deepEqual(copies.map((c) => c.title), ['겨울 ~85%', '[26FW] 가나', '26FW 신상']);
  assert.equal(copies[1].body, '가\n나');
});

test('숫자로 시작하는 본문은 새 제목으로 보지 않는다', () => {
  assert.deepEqual(parseCopies('1. 제목\n1.5배 커진 혜택\n둘째'), [{ title: '제목', body: '1.5배 커진 혜택\n둘째' }]);
});

test('번호 뒤에 공백이 없어도 제목으로 본다', () => {
  assert.deepEqual(parseCopies('1.제목\n본문'), [{ title: '제목', body: '본문' }]);
});

test('근거 없는 숫자를 찾는다', () => {
  const copy = { title: '[26FW] 쿠폰 5,000원', body: '최대 41% + 17% 혜택' };
  assert.deepEqual(unknownNumbers(copy, '2026 / 5000 Coupon / ~41%'), ['17']);
});

test('비슷한 과거 문안을 먼저 고른다', () => {
  const h = (title: string, at: number): HistoryItem => ({ id: title, title, body: '지금 만나보세요', at, from: 'moved' });
  const list = [h('차카 가을 신상', 3), h('사아 커플룩', 1), h('문구 아이템', 2)];
  assert.equal(similarCopies('사아 홀리데이', list, 1)[0].title, '사아 커플룩');
});
