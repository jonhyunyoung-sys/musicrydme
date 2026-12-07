import path from 'node:path';

const root = path.resolve(import.meta.dir, '..');
const docsDir = path.join(root, 'docs');

await import('./build.ts');

const server = Bun.serve({
  port: 4173,
  fetch(req) {
    const url = new URL(req.url);
    const pathname = url.pathname === '/' ? '/index.html' : url.pathname;
    const file = Bun.file(path.join(docsDir, pathname));
    return new Response(file);
  },
});

console.log(`Dev preview server running at http://localhost:${server.port}`);
