const path = require('node:path');
const ts = require('typescript');
const { checkImportCycles } = require('../../tools/architecture/import-graph.cjs');
const root = path.resolve(__dirname, '..', 'src');
const result = checkImportCycles({ root, ts, ignoredDirectories: ['generated'] });
console.log('Architecture: no import cycles (' + result.fileCount + ' TypeScript files)');
