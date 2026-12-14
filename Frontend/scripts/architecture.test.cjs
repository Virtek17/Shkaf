const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { Linter } = require('eslint');
const parser = require('@typescript-eslint/parser');
const architecture = require('./eslint-architecture.cjs');

function messages(file, source) {
  return new Linter().verify(source, [{ files: ['**/*.tsx'], languageOptions: { parser }, plugins: { architecture }, rules: { 'architecture/boundaries': 'error' } }],
    { filename: path.resolve(__dirname, '../src', file + '.tsx') });
}
function allowed(file, source) { assert.deepEqual(messages(file, source), [], `${file}: ${source}`); }
function forbidden(file, source) {
  const result = messages(file, source);
  assert.ok(result.some(message => message.ruleId === 'architecture/boundaries'), `${file}: ${source} must be rejected`);
  assert.ok(!result.some(message => message.fatal), 'A parser error must not be mistaken for a working rule');
}

test('frontend allows layer dependencies, public APIs, own files and assets', () => {
  allowed('core/providers/probe', "import x from '@/features/catalog';");
  allowed('features/catalog/probe', "import x from '@/entities/product/index.ts';");
  allowed('features/catalog/probe', "import x from './components/product-card';");
  allowed('shared/probe', "import x from './theme/use-theme';");
  allowed('entities/product/mocks/probe', "const x = require('../../../../assets/images/products/drel.jpg');");
  allowed('features/rentals/model/probe', "import type { ReactNode } from 'react';");
  allowed('features/rentals/model/probe', "import { type ReactNode } from 'react';");
});

test('frontend rejects upward dependencies including relative paths and re-exports', () => {
  forbidden('features/catalog/probe', "import x from '@/core/providers/app-providers';");
  forbidden('features/catalog/probe', "import x from '@/features/../core/providers/app-providers';");
  forbidden('features/catalog/probe', "import x from '../../app/_layout';");
  forbidden('core/probe', "import x from '@/app/_layout';");
  forbidden('entities/product/probe', "export * from '@/features/catalog';");
  forbidden('shared/probe', "export { x } from '@/entities/product';");
  forbidden('shared/probe', "import x from '../../Backend/src/app.module';");
});

test('frontend checks type imports, dynamic imports, require and import-equals at module boundaries', () => {
  for (const source of [
    "import type { Foo } from '@/entities/product/model/product';",
    "const x = import('@/entities/product/model/product');",
    "const x = require('@/entities/product/model/product');",
    "import x = require('@/entities/product/model/product');",
  ]) forbidden('features/catalog/probe', source);
  forbidden('entities/product/model/probe', "import x from '@/entities/product';");
  forbidden('entities/product/model/probe', "import x from '../index';");
});

test('frontend protects pure rental models against framework and UI imports', () => {
  forbidden('features/rentals/model/probe', "import { useState } from 'react';");
  forbidden('features/rentals/model/probe', "const x = import('expo-router');");
  forbidden('features/rentals/model/probe', "export * from '../hooks/use-rental-flow';");
  allowed('features/rentals/model/rental-provider', "import { useEffect } from 'react';");
});
