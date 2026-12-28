export type Row = { n: number; title: string; meta: string; url: string; err: string };
export type Copy = { title: string; body: string };
export type HistoryItem = Copy & { id: string; at: number; from: 'moved' | 'saved' };
export type WriteRequest = { row: Pick<Row, 'title' | 'meta' | 'url'>; fresh: boolean; pasted: string; previous: Copy | null };
export type WriteResult = Copy & { pageFailed: string; warnings: string[] };

export type Provider = 'gemini' | 'gpt';
export type Settings = { provider: Provider; saved: Record<Provider, boolean>; dir: string };

export const AI_NAME: Record<Provider, string> = { gemini: 'Gemini', gpt: 'GPT' };
export const MAX_ROWS = 6;

/** 한 줄에 기획전 하나. 제목, 키워드·혜택, 링크는 탭이나 두 칸 이상 공백으로 구분한다. */
export function parseRows(text: string): Row[] {
  return text.split('\n').filter((l) => l.trim()).map((line, i) => {
    const url = line.match(/https?:\/\/\S+/)?.[0] ?? '';
    const rest = line.replace(url, '');
    // 탭으로 시작하면 제목 칸이 빈 것이므로 앞쪽 탭을 남긴다. 링크가 맨 앞이면 링크 뒤의 탭일 뿐이다.
    const cells = line.trimStart().startsWith(url) ? rest.trim() : rest.trimEnd().replace(/^[^\S\t]+/, '');
    const [title, ...meta] = cells.split(/\t+|\s{2,}/);
    const err = i >= MAX_ROWS ? `최대 ${MAX_ROWS}줄까지 만들 수 있습니다.`
      : !URL.canParse(url) ? '링크가 없습니다. 이 줄은 제외됩니다.'
      : !title ? '제목이 없습니다. 이 줄은 제외됩니다.' : '';
    return { n: i + 1, title: title || '제목 없음', meta: meta.join(' '), url, err };
  });
}

/** "1. 제목" 다음 줄들을 본문으로 묶는다. "1.5배"처럼 점 바로 뒤가 숫자면 제목이 아니다. */
export function parseCopies(text: string): Copy[] {
  const out: { title: string; body: string[] }[] = [];
  for (const line of text.split('\n').map((l) => l.trim())) {
    const head = line.match(/^\d+\.(?!\d)\s*(.+)$/);
    if (head) out.push({ title: head[1], body: [] });
    else if (line) out.at(-1)?.body.push(line);
  }
  return out.filter((c) => c.body.length).map((c) => ({ title: c.title, body: c.body.join('\n') }));
}

export const formatCopy = (n: number, c: Copy) => `${n}. ${c.title}\n${c.body}`;

const numbers = (s: string) => (s.match(/\d[\d,]*(?:\.\d+)?/g) ?? []).map((x) => x.replace(/,/g, ''));

/** 문안에 쓴 숫자 중 근거 자료에 없는 것. 26FW와 2026처럼 줄여 쓴 연도는 같은 것으로 본다. */
export function unknownNumbers(copy: Copy, source: string): string[] {
  const known = new Set(numbers(source));
  for (const x of [...known]) if (/^(19|20)\d\d$/.test(x)) known.add(x.slice(2));
  return [...new Set(numbers(`${copy.title}\n${copy.body}`))].filter((x) => !known.has(x));
}

const pairs = (s: string) => {
  const t = s.toLowerCase().replace(/[^\p{L}]/gu, '');
  return new Set(Array.from({ length: Math.max(t.length - 1, 0) }, (_, i) => t.slice(i, i + 2)));
};

/** 글자가 많이 겹치는 과거 문안부터 고른다. 겹치는 정도가 같으면 최신순이다. */
export function similarCopies(query: string, history: HistoryItem[], count: number): HistoryItem[] {
  const q = pairs(query);
  return history
    .map((h) => {
      const p = pairs(h.title + h.body);
      return { h, score: [...p].filter((x) => q.has(x)).length / Math.sqrt(p.size || 1) };
    })
    .sort((a, b) => b.score - a.score || b.h.at - a.h.at)
    .slice(0, count)
    .map((x) => x.h);
}
