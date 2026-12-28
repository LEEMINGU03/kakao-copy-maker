import { useState } from 'react';
import { parseCopies } from '../shared.ts';
import type { HistoryItem } from '../shared.ts';
import type { Say } from './App.tsx';
import { addHistory, removeHistory } from './api.ts';

export function History({ history, onHistory, say }: { history: HistoryItem[]; onHistory: (h: HistoryItem[]) => void; say: Say }) {
  const [text, setText] = useState('');
  const [saving, setSaving] = useState(false);
  const copies = parseCopies(text);
  const failed = (e: Error) => say(e.message);

  const move = () => {
    const at = Date.now();
    const items = copies.map((c, i): HistoryItem => ({ ...c, id: crypto.randomUUID(), at: at - i, from: 'moved' }));
    setSaving(true);
    // 저장하거나 되돌리는 사이에 새로 쓴 내용은 지우지 않는다.
    addHistory(items).then((h) => {
      onHistory(h);
      setText((now) => (now === text ? '' : now));
      say(`문안 ${items.length}개를 저장했습니다.`, () => removeHistory(items.map((x) => x.id)).then((r) => { onHistory(r); setText((now) => (now.trim() ? `${text}\n\n${now}` : text)); }, failed));
    }, failed).finally(() => setSaving(false));
  };
  const remove = (item: HistoryItem) => removeHistory([item.id]).then((h) => {
    onHistory(h);
    say('문안을 삭제했습니다.', () => addHistory([item]).then(onHistory, failed));
  }, failed);

  return (
    <main>
      <section className="panel side" aria-label="기존 문안 추가">
        <label htmlFor="old">기존 문안 옮기기</label>
        <textarea id="old" className="paste" rows={11} value={text} onChange={(e) => setText(e.target.value)}
          placeholder={'1. 제목\n본문 첫 줄\n본문 둘째 줄\n\n2. 제목\n본문 첫 줄\n본문 둘째 줄'} />
        {text.trim() && !copies.length && <p><strong>문안을 찾지 못했습니다. "1. 제목"처럼 번호로 시작해 주세요.</strong></p>}
        <button className="kakao big" disabled={saving || !copies.length} onClick={move}>{copies.length ? `${copies.length}개 저장` : '저장'}</button>
        <p className="sub">여러 개를 한 번에 붙여넣을 수 있습니다. 새 문안을 만들 때 말투와 형식만 참고하고, 과거 할인율은 가져오지 않습니다.</p>
      </section>
      <section className="results" aria-label="저장된 문안">
        <h2>저장된 문안 {history.length}개</h2>
        {!history.length && <div className="empty">아직 저장된 문안이 없습니다. 기존 문안을 붙여넣어 시작하세요.</div>}
        <div className="list">
          {history.map((h) => (
            <article key={h.id}>
              <div>
                <strong>{h.title}</strong>
                <p>{h.body}</p>
                <span className="sub">{h.from === 'moved' ? '옮겨온 문안' : `${new Date(h.at).toLocaleDateString('ko-KR')} 저장`}</span>
              </div>
              <button className="plain sub" aria-label={`${h.title} 삭제`} onClick={() => remove(h)}>삭제</button>
            </article>
          ))}
        </div>
      </section>
    </main>
  );
}
