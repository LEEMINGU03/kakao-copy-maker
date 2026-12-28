import { useEffect, useRef, useState } from 'react';
import logo from '../../assets/logo/logo.svg';
import { AI_NAME } from '../shared.ts';
import type { HistoryItem, Settings } from '../shared.ts';
import { getState } from './api.ts';
import { History } from './History.tsx';
import { KeyForm } from './KeyForm.tsx';
import { Make } from './Make.tsx';

export type Say = (text: string, undo?: () => void) => void;

export function App() {
  const [view, setView] = useState<'make' | 'history' | 'key'>('make');
  const [settings, setSettings] = useState<Settings | null>(null);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [toast, setToast] = useState<{ text: string; undo?: () => void } | null>(null);
  const [loadError, setLoadError] = useState('');
  const timer = useRef(0);

  const say: Say = (text, undo) => {
    clearTimeout(timer.current);
    setToast({ text, undo });
    timer.current = window.setTimeout(() => setToast(null), undo ? 7000 : 4000);
  };

  const load = () => {
    setLoadError('');
    getState().then((s) => { setSettings(s.settings); setHistory(s.history); }, (e) => setLoadError(e.message));
  };
  useEffect(load, []);

  if (!settings) return loadError ? <div className="empty" role="alert"><p>{loadError}</p><button className="outline" onClick={load}>다시 시도</button></div> : null;
  if (!settings.saved[settings.provider]) return <KeyForm settings={settings} onSaved={setSettings} />;

  const tab = (id: typeof view, label: string) => (
    <button className="tab" aria-pressed={view === id} onClick={() => setView(id)}>{label}</button>
  );
  return (
    <>
      <header>
        <div className="bar">
          <h1><img className="logo" src={logo} alt="카카오 문안" /></h1>
          <nav aria-label="화면">{tab('make', '문안 만들기')}{tab('history', `히스토리 ${history.length}`)}</nav>
          <button className="plain sub push" onClick={() => setView('key')}>AI 설정 ({AI_NAME[settings.provider]})</button>
        </div>
      </header>
      {/* 다른 화면에 다녀와도 만들던 문안과 입력이 남도록 숨기기만 한다. */}
      <div hidden={view !== 'make'}><Make say={say} onHistory={setHistory} noHistory={!history.length} openHistory={() => setView('history')} /></div>
      <div hidden={view !== 'history'}><History history={history} onHistory={setHistory} say={say} /></div>
      {view === 'key' && <KeyForm settings={settings} onSaved={(s) => { setSettings(s); setView((v) => (v === 'key' ? 'make' : v)); say(`${AI_NAME[s.provider]}로 문안을 만듭니다.`); }} onCancel={() => setView('make')} />}
      {toast && (
        <div className="toast" role="status">
          <span>{toast.text}</span>
          {toast.undo && <button onClick={() => { toast.undo!(); setToast(null); }}>되돌리기</button>}
        </div>
      )}
    </>
  );
}
