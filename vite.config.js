import { defineConfig } from 'vite';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

// Build-time HTML include plugin. Replaces every `<!--include:relative/path.html-->`
// marker (optional surrounding whitespace) with the UTF-8 contents of that file,
// resolved from the project root, recursively. Throws if a referenced file is
// missing. Runs in both dev and build (transformIndexHtml fires in both).
function htmlIncludes(projectRoot) {
  const INCLUDE_RE = /[ \t]*<!--\s*include:(.+?)\s*-->[ \t]*/g;
  const expand = (relPath, seen) => {
    const abs = resolve(projectRoot, relPath);
    if (seen.has(abs)) {
      throw new Error(`htmlIncludes: circular include detected at ${relPath}`);
    }
    let contents;
    try {
      contents = readFileSync(abs, 'utf-8');
    } catch {
      throw new Error(`htmlIncludes: cannot resolve include "${relPath}" (${abs})`);
    }
    const nextSeen = new Set(seen).add(abs);
    return contents.replace(INCLUDE_RE, (_m, p1) => expand(p1.trim(), nextSeen));
  };
  return {
    name: 'html-includes',
    enforce: 'pre',
    transformIndexHtml(html) {
      return html.replace(INCLUDE_RE, (_m, p1) => expand(p1.trim(), new Set()));
    },
  };
}

// Phase 0 baseline: serve the existing single-file app under Vite and proxy the
// data API to the Python dev server (server.py on :3000). The /api proxy is a
// temporary crutch and is removed in Phase 2 when the repo/SQLite layer lands.
export default defineConfig({
  root: '.',
  plugins: [htmlIncludes(process.cwd())],
  server: {
    port: 5173,
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
});
