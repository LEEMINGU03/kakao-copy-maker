import type { HistoryItem, Provider, Settings, WriteRequest, WriteResult } from '../shared.ts';

async function request(method: string, path: string, body?: object) {
  const res = await fetch(path, { method, headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body) })
    .catch(() => { throw new Error('프로그램이 꺼졌습니다. 실행 파일을 다시 열어 주세요.'); });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error);
  return data;
}

export const getState = (): Promise<{ settings: Settings; history: HistoryItem[] }> => request('GET', '/api/state');
export const saveKey = (provider: Provider, key: string): Promise<Settings> => request('POST', '/api/key', { provider, key });
export const write = (body: WriteRequest): Promise<WriteResult> => request('POST', '/api/write', body);
export const addHistory = (items: HistoryItem[]): Promise<HistoryItem[]> => request('POST', '/api/history', { items });
export const removeHistory = (ids: string[]): Promise<HistoryItem[]> => request('DELETE', '/api/history', { ids });
