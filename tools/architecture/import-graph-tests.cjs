const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { checkImportCycles } = require('./import-graph.cjs');

function removeFixture(root) {
  const target = path.resolve(root);
  if (path.dirname(target) !== path.resolve(os.tmpdir()) || !path.basename(target).startsWith('beri-arch02-')) throw new Error('Unexpected fixture cleanup path');
  fs.rmSync(target, { recursive: true, force: true });
}
function fixture(sources, run) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'beri-arch02-'));
  try {
    for (const [file, content] of Object.entries(sources)) {
      const target = path.join(root, file);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, content);
    }
    run(root);
  } finally {
    removeFixture(root);
  }
}
function registerImportGraphTests(ts) {
  const check = (root, options = {}) => checkImportCycles({ root, ts, ...options });
  test('import graph resolves aliases, ESM .js paths and directory index without cycles', () => fixture({
    'a.ts': "import { b } from '@/nested'; export const a = b;",
    'nested/index.ts': "export { b } from './b.js';",
    'nested/b.ts': 'export const b = 1;',
  }, root => assert.equal(check(root, { aliases: { '@/': root } }).fileCount, 3)));

  test('import graph rejects static, re-export and import-equals cycles', () => {
    for (const source of ["import { b } from './b.js';", "export * from './b';", "export { b } from './b';", "import b = require('./b');", "import {} from './b';"]) fixture({
      'a.ts': source + ' export const a = 1;', 'b.ts': "import { a } from './a'; export const b = a;",
    }, root => assert.throws(() => check(root), /Циклическая зависимость:/));
  });

  test('import graph catches nested literal dynamic-import and require cycles', () => {
    for (const source of ["export function lazy() { return import('./b'); }", "export function lazy() { return require('./b'); }"]) fixture({
      'a.ts': source, 'b.ts': "import './a';",
    }, root => assert.throws(() => check(root), /Циклическая зависимость:/));
  });

  test('import graph excludes type-only imports and re-exports but retains mixed runtime imports', () => {
    for (const source of ["import type { B } from './b';", "import { type B } from './b';", "export type { B } from './b';", "export { type B } from './b';"]) fixture({
      'a.ts': source + ' export const a = 1;', 'b.ts': "import { a } from './a'; export type B = typeof a; export const b = a;",
    }, root => assert.equal(check(root).fileCount, 2));
    fixture({ 'a.ts': "import { type B, b } from './b'; export const a = b;", 'b.ts': "import { a } from './a'; export type B = number; export const b = a;" },
      root => assert.throws(() => check(root), /Циклическая зависимость:/));
  });

  test('import graph excludes generated code explicitly and handles side-effect imports', () => fixture({
    'a.ts': "import './generated/client';",
    'generated/client.ts': "import './client';",
  }, root => {
    assert.equal(check(root, { ignoredDirectories: ['generated'] }).fileCount, 1);
    assert.throws(() => check(root), /Циклическая зависимость:/);
  }));
}
module.exports = { registerImportGraphTests };
