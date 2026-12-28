// dist/app.cjs를 Node.js와 합쳐 설치 없이 실행되는 Windows 파일 하나로 만든다.
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { inject } from 'postject';

const out = 'release/KakaoCopy.exe';
writeFileSync('dist/sea.json', JSON.stringify({ main: 'dist/app.cjs', output: 'dist/app.blob', disableExperimentalSEAWarning: true }));
execFileSync(process.execPath, ['--experimental-sea-config', 'dist/sea.json'], { stdio: 'inherit' });

let exe = readFileSync(process.execPath);
const header = exe.readUInt32LE(0x3c) + 24;
exe.writeUInt16LE(2, header + 68); // 검은 콘솔 창이 뜨지 않게 GUI 프로그램으로 표시한다.
// 내용이 바뀌면 Node.js의 기존 서명은 무효가 되므로 떼어낸다.
const cert = header + 112 + 4 * 8;
const [offset, size] = [exe.readUInt32LE(cert), exe.readUInt32LE(cert + 4)];
exe.fill(0, cert, cert + 8);
if (offset && offset + size === exe.length) exe = exe.subarray(0, offset);

mkdirSync('release', { recursive: true });
writeFileSync(out, exe);
await inject(out, 'NODE_SEA_BLOB', readFileSync('dist/app.blob'), { sentinelFuse: 'NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2' });
console.log(`${out} ${(readFileSync(out).length / 1e6).toFixed(0)}MB`);
