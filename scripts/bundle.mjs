// 화면을 HTML 하나로 합치고, 서버와 묶어 dist/app.cjs 하나로 만든다.
import { build } from 'esbuild';
import { readFileSync, writeFileSync } from 'node:fs';

const file = 'dist/web/index.html';
const asset = (p) => readFileSync('dist/web' + p, 'utf8');
writeFileSync(file, readFileSync(file, 'utf8')
  .replace(/<script type="module"[^>]*src="([^"]+)"[^>]*><\/script>/, (_, p) => `<script type="module">${asset(p).replaceAll('</script', '<\\/script')}</script>`)
  .replace(/<link rel="stylesheet"[^>]*href="(\/assets[^"]+)"[^>]*>/, (_, p) => `<style>${asset(p)}</style>`)
  .replace(/(<link rel="icon"[^>]*href=")(\/assets[^"]+)"/, (_, tag, p) => `${tag}data:image/svg+xml,${encodeURIComponent(asset(p))}"`));

await build({ entryPoints: ['src/server/index.ts'], outfile: 'dist/app.cjs', bundle: true, platform: 'node', target: 'node22', format: 'cjs', loader: { '.html': 'text' } });
