const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { Linter } = require('eslint');
const { parser } = require('typescript-eslint');
const architecture = require('../scripts/eslint-architecture.cjs');

function messages(file, source) {
  return new Linter().verify(source, [{ files: ['**/*.ts'], languageOptions: { parser }, plugins: { architecture }, rules: { 'architecture/boundaries': 'error' } }],
    { filename: path.resolve(__dirname, '../src', file + '.ts') });
}
function allowed(file, source) { assert.deepEqual(messages(file, source), [], `${file}: ${source}`); }
function forbidden(file, source) {
  const result = messages(file, source);
  assert.ok(result.some(message => message.ruleId === 'architecture/boundaries'), `${file}: ${source} must be rejected`);
  assert.ok(!result.some(message => message.fatal), 'A parser error is not proof of enforcement');
}

test('backend allows composition, local imports, public module API and explicit read projections', () => {
  allowed('main', "import { createApp } from './create-app.js';");
  allowed('create-app', "import { AppModule } from './app.module.js';");
  allowed('modules/catalog/products.controller', "import { ProductsQuery } from './products.query.js';");
  allowed('modules/rentals/application/probe', "import type { Item } from '../../inventory/index.js';");
  allowed('modules/catalog/catalog.module', "import { DatabaseModule } from '../../database/database.module.js';");
  allowed('modules/catalog/products.query', "import { DatabaseService } from '../../database/database.service.js';");
  allowed('modules/locations/pickup-points.query', "import { Prisma } from '../../generated/prisma/client.js';");
  allowed('modules/catalog/infrastructure/probe', "import { DatabaseService } from '../../../database/database.service.js';");
});

test('backend rejects cross-module internal imports in all supported import forms', () => {
  for (const source of [
    "import { x } from '../locations/pickup-points.query.js';",
    "export * from '../locations/pickup-points.query.js';",
    "export { x } from '../locations/pickup-points.query.js';",
    "const x = import('../locations/pickup-points.query.js');",
    "const x = require('../locations/pickup-points.query.js');",
    "import x = require('../locations/pickup-points.query.js');",
    "import type { x } from '../locations/pickup-points.query.js';",
  ]) forbidden('modules/catalog/probe', source);
});

test('backend rejects frontend, upward infrastructure dependencies and database access from controllers', () => {
  forbidden('modules/catalog/probe', "import x from '../../../../Frontend/src/entities/product';");
  forbidden('modules/catalog/probe', "import x from 'react-native';");
  forbidden('modules/catalog/probe', "import x from '@/entities/product';");
  forbidden('common/probe', "import x from '../modules/catalog/index.js';");
  forbidden('database/probe', "import x from '../modules/catalog/index.js';");
  forbidden('modules/catalog/probe', "import x from '../../create-app.js';");
  forbidden('modules/catalog/products.controller', "import x from '../../database/database.service.js';");
  forbidden('modules/catalog/new.query', "import x from '../../database/database.service.js';");
});

test('backend domain rejects framework, HTTP, ORM and infrastructure types as well as runtime imports', () => {
  forbidden('modules/rentals/domain/probe', "import { Injectable } from '@nestjs/common';");
  forbidden('modules/rentals/domain/probe', "import Stripe from 'stripe';");
  forbidden('modules/rentals/domain/probe', "import type { PrismaClient } from '@prisma/client';");
  forbidden('modules/rentals/domain/probe', "import x from '../infrastructure/adapter.js';");
  forbidden('modules/rentals/domain/probe', "import x from '../../../common/http/catalog-errors.js';");
  allowed('modules/rentals/domain/probe', "import type { Rental } from './rental.js';");
});
