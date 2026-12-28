import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { HistoryItem, Provider, Settings } from '../shared.ts';

const dir = process.env.KAKAO_DATA_DIR ?? join(homedir(), '.kakao-copy');
const historyFile = join(dir, 'history.json');
const providerFile = join(dir, 'provider.txt');
const keyFile = (p: Provider) => join(dir, p === 'gemini' ? 'key.txt' : 'key-gpt.txt');

// 쓰는 도중에 꺼져도 기존 파일이 깨지지 않도록 임시 파일에 쓴 뒤 바꾼다.
function save(file: string, text: string) {
  mkdirSync(dir, { recursive: true });
  writeFileSync(file + '.tmp', text);
  renameSync(file + '.tmp', file);
}

export function readHistory(): HistoryItem[] {
  return existsSync(historyFile) ? JSON.parse(readFileSync(historyFile, 'utf8')) : [];
}

export function addHistory(items: HistoryItem[]): HistoryItem[] {
  const ids = new Set(items.map((x) => x.id));
  const next = [...items, ...readHistory().filter((x) => !ids.has(x.id))].sort((a, b) => b.at - a.at);
  save(historyFile, JSON.stringify(next, null, 2));
  return next;
}

export function removeHistory(ids: string[]): HistoryItem[] {
  const next = readHistory().filter((x) => !ids.includes(x.id));
  save(historyFile, JSON.stringify(next, null, 2));
  return next;
}

// Windows 사용자 계정에 묶인 암호화(DPAPI). 키는 명령줄이 아니라 표준 입력으로만 넘긴다.
function powershell(script: string, input: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const p = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { windowsHide: true });
    let out = '';
    p.stdout.on('data', (d) => (out += d));
    p.on('error', reject);
    p.on('close', (code) => (code === 0 && out.trim() ? resolve(out.trim()) : reject(new Error('Windows 암호화를 사용할 수 없습니다.'))));
    p.stdin.end(input);
  });
}

const keys: Partial<Record<Provider, string>> = {};

export async function loadKey(p: Provider): Promise<string> {
  if (keys[p] !== undefined) return keys[p];
  const key = !existsSync(keyFile(p)) ? '' : await powershell(
    "$ErrorActionPreference='Stop'; $s = [Console]::In.ReadToEnd().Trim() | ConvertTo-SecureString; [Net.NetworkCredential]::new('', $s).Password",
    readFileSync(keyFile(p), 'utf8'),
  ).catch(() => '');
  // 읽는 동안 새 키가 저장되었으면 그 키를 쓴다.
  return keys[p] ??= key;
}

export async function saveKey(p: Provider, value: string) {
  save(keyFile(p), await powershell(
    "$ErrorActionPreference='Stop'; [Console]::In.ReadToEnd().Trim() | ConvertTo-SecureString -AsPlainText -Force | ConvertFrom-SecureString",
    value,
  ));
  keys[p] = value;
}

export const getProvider = (): Provider => (existsSync(providerFile) && readFileSync(providerFile, 'utf8') === 'gpt' ? 'gpt' : 'gemini');
export const setProvider = (p: Provider) => save(providerFile, p);

export async function getSettings(): Promise<Settings> {
  const [gemini, gpt] = await Promise.all([loadKey('gemini'), loadKey('gpt')]);
  return { provider: getProvider(), saved: { gemini: !!gemini, gpt: !!gpt }, dir };
}
