import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dir, '..');
const outDir = path.join(root, 'docs');

// 1. gas/Code.gs -> src/data/gasCodeSource.ts 동기화
const gasCode = fs.readFileSync(path.join(root, 'gas', 'Code.gs'), 'utf8');
fs.writeFileSync(
  path.join(root, 'src', 'data', 'gasCodeSource.ts'),
  `export const GAS_CODE_SOURCE = ${JSON.stringify(gasCode)};\n`
);

// 2. docs 폴더 초기화 및 public/assets 복사
fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });
const publicAssets = path.join(root, 'public', 'assets');
if (fs.existsSync(publicAssets)) {
  fs.cpSync(publicAssets, path.join(outDir, 'assets'), { recursive: true });
}

// 3. Bun 네이티브 번들링 (TSX + CSS, 프로덕션 모드)
const result = await Bun.build({
  entrypoints: [path.join(root, 'src', 'main.tsx')],
  outdir: outDir,
  target: 'browser',
  minify: true,
  sourcemap: 'none',
  naming: '[name].[ext]',
  define: {
    'process.env.NODE_ENV': '"production"',
  },
});

if (!result.success) {
  console.error('Build failed:');
  for (const log of result.logs) console.error(log);
  process.exit(1);
}

// 4. CSS 파일 확인 및 index.html 생성
const hasCss = fs.existsSync(path.join(outDir, 'main.css'));
if (!hasCss) {
  fs.copyFileSync(path.join(root, 'src', 'index.css'), path.join(outDir, 'main.css'));
}

const html = `<!doctype html>
<html lang="ko">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
    <title>학교 가는 길 · 기악합주 리듬게임</title>
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link
      href="https://fonts.googleapis.com/css2?family=Jua&family=Noto+Sans+KR:wght@400;500;600;700;800&display=swap"
      rel="stylesheet"
    />
    <link rel="stylesheet" href="./main.css" />
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="./main.js"></script>
  </body>
</html>
`;

fs.writeFileSync(path.join(outDir, 'index.html'), html, 'utf8');
fs.writeFileSync(path.join(outDir, '.nojekyll'), '', 'utf8');

const files = fs.readdirSync(outDir);
console.log('Built GitHub Pages bundle into docs/:', files.join(', '));
for (const f of files) {
  const st = fs.statSync(path.join(outDir, f));
  console.log(`  ${f}: ${(st.size / 1024).toFixed(1)} KB`);
}
