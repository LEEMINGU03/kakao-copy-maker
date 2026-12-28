import { useState } from 'react';
import { formatCopy, parseRows } from '../shared.ts';
import type { Copy, HistoryItem, Row } from '../shared.ts';
import type { Say } from './App.tsx';
import { addHistory, removeHistory, write } from './api.ts';

type Card = Copy & {
  row: Row;
  loading: boolean;
  error: string;
  pageFailed: string;
  warnings: string[];
  previous: Copy | null;
  pasteOpen: boolean;
  pasted: string;
};

const PLACEHOLDER = '제목   키워드 / 혜택   링크\n한 줄에 하나씩, 최대 6줄';

type Props = { say: Say; onHistory: (h: HistoryItem[]) => void; noHistory: boolean; openHistory: () => void };

export function Make({ say, onHistory, noHistory, openHistory }: Props) {
  const [input, setInput] = useState('');
  const [cards, setCards] = useState<Card[]>([]);
  const [saved, setSaved] = useState(false);

  const rows = parseRows(input);
  const good = rows.filter((r) => !r.err);
  const busy = cards.some((c) => c.loading);
  const ready = cards.filter((c) => c.title && !c.loading);

  const patch = (n: number, change: Partial<Card>) => {
    setSaved(false);
    setCards((cs) => cs.map((c) => (c.row.n === n ? { ...c, ...change } : c)));
  };

  const run = async (card: Card, fresh: boolean) => {
    const { row, title, body, pasted } = card;
    const previous = title ? { title, body } : null;
    patch(row.n, { loading: true, error: '' });
    try {
      const result = await write({ row, fresh, pasted, previous });
      patch(row.n, { ...result, previous, loading: false, pasteOpen: false });
    } catch (e) {
      patch(row.n, { loading: false, error: (e as Error).message });
    }
  };

  const generate = async () => {
    const before = { cards, saved };
    const next = good.map((row): Card => ({ row, title: '', body: '', loading: true, error: '', pageFailed: '', warnings: [], previous: null, pasteOpen: false, pasted: '' }));
    setCards(next);
    setSaved(false);
    await Promise.all(next.map((c) => run(c, true)));
    if (before.cards.length) say('새 문안을 만들었습니다.', () => { setCards(before.cards); setSaved(before.saved); });
  };

  const copy = (text: string, done: string) =>
    navigator.clipboard.writeText(text).then(() => say(done), () => say('복사하지 못했습니다. 문안을 직접 선택해 복사해 주세요.'));

  const save = async () => {
    const at = Date.now();
    const items = ready.map((c, i): HistoryItem => ({ id: crypto.randomUUID(), title: c.title, body: c.body, at: at - i, from: 'saved' }));
    try {
      onHistory(await addHistory(items));
      setSaved(true);
      say('히스토리에 저장했습니다.', () => removeHistory(items.map((x) => x.id)).then((h) => { onHistory(h); setSaved(false); }, (e) => say(e.message)));
    } catch (e) { say((e as Error).message); }
  };

  return (
    <main>
      <section className="panel side" aria-label="기획전 입력">
        <div className="head">
          <label htmlFor="src">기획전 붙여넣기</label>
          <button className="plain sub" disabled={!input} onClick={() => { setInput(''); say('입력을 비웠습니다.', () => setInput(input)); }}>비우기</button>
        </div>
        <textarea id="src" className="paste" rows={9} placeholder={PLACEHOLDER} value={input} onChange={(e) => setInput(e.target.value)} />
        <button className="kakao big" disabled={busy || !good.length} onClick={generate}>
          {busy ? '만드는 중' : good.length ? `문안 ${good.length}개 만들기` : '문안 만들기'}
        </button>
        {rows.length > 0 && (
          <ol className="rows">
            {rows.map((r) => (
              <li key={r.n}>
                <b>{r.n}</b>
                <div>
                  <div className="name">{r.title}</div>
                  <div className="sub">{r.err ? <strong>{r.err}</strong> : r.meta}</div>
                </div>
              </li>
            ))}
          </ol>
        )}
      </section>

      <section className="results" aria-label="생성된 문안">
        <div className="actions">
          <h2>{busy ? `${cards.length}개 중 ${cards.filter((c) => !c.loading).length}개 완료` : '완성된 문안'}</h2>
          <button className="outline" disabled={busy || saved || !ready.length} onClick={save}>{saved ? '저장됨' : '히스토리에 저장'}</button>
          <button className="dark" disabled={busy || !ready.length}
            onClick={() => copy(ready.map((c) => formatCopy(c.row.n, c)).join('\n\n'), `문안 ${ready.length}개를 복사했습니다.`)}>전체 복사</button>
        </div>
        {noHistory && (
          <div className="note">
            <div><strong>참고할 기존 문안이 없습니다</strong><p>기존 문안을 옮겨두면 그 말투와 형식에 맞춰 만듭니다.</p></div>
            <button className="link" onClick={openHistory}>기존 문안 옮기기</button>
          </div>
        )}
        {!cards.length && <div className="empty">왼쪽에 기획전을 붙여넣고 문안 만들기를 누르면 여기에 나옵니다.</div>}
        {cards.map((c) => {
          const n = c.row.n;
          const notes = [c.error, c.pageFailed && `${c.pageFailed} 입력한 값으로만 만들었습니다.`, ...c.warnings].filter(Boolean);
          return (
            <article className="card" key={n}>
              <div className="tools">
                <b>{n}</b>
                <a href={c.row.url} target="_blank" rel="noreferrer">{c.row.url.replace(/^https?:\/\//, '')}</a>
                {c.previous && !c.loading && (
                  <button className="plain sub" onClick={() => patch(n, { ...c.previous!, previous: { title: c.title, body: c.body } })}>이전 문안</button>
                )}
                <button className="plain" aria-label={`${n}번 복사`} disabled={c.loading || !c.title} onClick={() => copy(formatCopy(n, c), `${n}번 문안을 복사했습니다.`)}>복사</button>
                <button className="stone" aria-label={`${n}번 재생성`} disabled={c.loading} onClick={() => run(c, false)}>재생성</button>
              </div>
              {c.loading ? <div className="loading" role="status">기획전을 읽고 문안을 쓰고 있습니다</div> : (
                <>
                  {c.title && (
                    <>
                      <input className="edit title" aria-label={`${n}번 제목`} value={c.title} onChange={(e) => patch(n, { title: e.target.value })} />
                      <textarea className="edit" rows={2} aria-label={`${n}번 본문`} value={c.body} onChange={(e) => patch(n, { body: e.target.value })} />
                    </>
                  )}
                  {notes.length > 0 && (
                    <div className="note">
                      <div><strong>확인 필요</strong>{notes.map((x) => <p key={x}>{x}</p>)}</div>
                      {c.pageFailed && <button className="link" onClick={() => patch(n, { pasteOpen: !c.pasteOpen })}>내용 직접 넣기</button>}
                    </div>
                  )}
                  {c.pasteOpen && (
                    <div className="direct">
                      <textarea className="paste" rows={4} aria-label={`${n}번 기획전 내용`} placeholder="기획전 페이지의 글을 복사해 붙여넣으세요" value={c.pasted} onChange={(e) => patch(n, { pasted: e.target.value })} />
                      <button className="kakao" disabled={!c.pasted.trim()} onClick={() => run(c, false)}>이 내용으로 다시 만들기</button>
                    </div>
                  )}
                </>
              )}
            </article>
          );
        })}
      </section>
    </main>
  );
}
