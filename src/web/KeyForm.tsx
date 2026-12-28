import { useState } from 'react';
import logo from '../../assets/logo/logo.svg';
import { AI_NAME } from '../shared.ts';
import type { Provider, Settings } from '../shared.ts';
import { saveKey } from './api.ts';

const INFO: Record<Provider, { site: string; url: string; company: string }> = {
  gemini: { site: 'Google AI Studio', url: 'https://aistudio.google.com/apikey', company: 'Google' },
  gpt: { site: 'OpenAI', url: 'https://platform.openai.com/api-keys', company: 'OpenAI' },
};

export function KeyForm({ settings, onSaved, onCancel }: { settings: Settings; onSaved: (s: Settings) => void; onCancel?: () => void }) {
  const [provider, setProvider] = useState(settings.provider);
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const saved = settings.saved[provider];
  const info = INFO[provider];

  const submit = async () => {
    setBusy(true);
    setError('');
    try { onSaved(await saveKey(provider, key)); } catch (e) { setError((e as Error).message); setBusy(false); }
  };
  return (
    <form className="panel key" onSubmit={(e) => { e.preventDefault(); submit(); }}>
      <h1><img className="logo" src={logo} alt="카카오 문안" /></h1>
      <fieldset className="choice" aria-label="사용할 AI" disabled={busy}>
        {(Object.keys(AI_NAME) as Provider[]).map((p) => (
          <label key={p}>
            <input type="radio" name="provider" checked={p === provider} onChange={() => { setProvider(p); setKey(''); setError(''); }} />
            {AI_NAME[p]}
          </label>
        ))}
      </fieldset>
      <label htmlFor="key">{AI_NAME[provider]} API 키</label>
      <input id="key" type="password" autoComplete="off" placeholder={saved ? '저장된 키가 있습니다. 바꿀 때만 입력하세요' : ''} value={key} onChange={(e) => setKey(e.target.value)} />
      {error && <p role="alert"><strong>{error}</strong></p>}
      <button className="kakao big" disabled={busy || (!key.trim() && !saved)}>{busy ? '확인하는 중' : key.trim() || !saved ? '저장하고 시작' : `${AI_NAME[provider]} 사용`}</button>
      {onCancel && <button type="button" className="plain" onClick={onCancel}>취소</button>}
      <p className="sub">
        키는 <a href={info.url} target="_blank" rel="noreferrer">{info.site}</a>에서 만들 수 있습니다.
        {provider === 'gpt' && ' ChatGPT 구독과 API 요금은 별개입니다.'} 문안을 만들 때 입력값, 기획전 내용, 과거 문안이 {info.company}로 전송됩니다.
      </p>
      <p className="sub">
        히스토리와 API 키는 이 PC의 아래 폴더에 저장됩니다. 키는 암호화됩니다.<br />
        <code>{settings.dir}</code>
      </p>
    </form>
  );
}
