// The fault this test exists for: a module the function cannot load.
//
// The client build tolerates an import without a file extension; the serverless
// build keeps the specifier as written, so "./share" becomes a module that does
// not exist and every API route answers 500 while the build stays green. This
// test reaches the server entry's import graph and checks every relative import
// names its file, so the next one is caught before a deploy rather than after.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function resolveModule(specifier: string, fromFile: string): string | null {
  const base = resolve(dirname(fromFile), specifier);
  // "./signals.js" in source means signals.ts on disk: the build keeps the
  // specifier, TypeScript keeps the file.
  const withoutJs = base.replace(/\.js$/, '');
  for (const candidate of [base, `${withoutJs}.ts`, `${withoutJs}.tsx`]) {
    if (existsSync(candidate) && !candidate.endsWith('/')) return candidate;
  }
  return null;
}

function importGraph(entry: string): { files: string[]; extensionless: string[]; missing: string[] } {
  const seen = new Set<string>();
  const extensionless: string[] = [];
  const missing: string[] = [];
  const queue = [resolve(root, entry)];

  while (queue.length > 0) {
    const file = queue.pop() as string;
    if (seen.has(file) || !existsSync(file)) continue;
    seen.add(file);

    const source = readFileSync(file, 'utf8');
    for (const match of source.matchAll(/from\s+['"](\.[^'"]*)['"]/g)) {
      const specifier = match[1];
      const target = resolveModule(specifier, file);
      if (!/\.(js|ts|tsx|json)$/.test(specifier)) extensionless.push(`${file} -> ${specifier}`);
      if (target) queue.push(target);
      else missing.push(`${file} -> ${specifier}`);
    }
  }

  return { files: [...seen], extensionless, missing };
}

test('every relative import the API function reaches names its file', () => {
  const graph = importGraph('app.ts');
  assert.ok(graph.files.length > 5, 'the import graph should not be a single file');
  assert.deepEqual(graph.extensionless, [], 'extensionless imports break the serverless build');
  assert.deepEqual(graph.missing, [], 'imports that resolve nowhere');
});

test('the client-only modules the function may later reach are named too', () => {
  for (const file of ['src/lib/api.ts', 'src/lib/explanations.ts', 'src/lib/offline-filter.ts', 'src/lib/supabase.ts']) {
    const graph = importGraph(file);
    assert.deepEqual(graph.extensionless, [], `${file} has an extensionless import`);
  }
});
