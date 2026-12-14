const fs = require('node:fs');
const path = require('node:path');

/** Shared build-time tool; each npm package supplies its own TypeScript installation. */
function checkImportCycles({ root, ts, aliases = {}, ignoredDirectories = [] }) {
  root = path.resolve(root);
  const walk = dir => fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry =>
    entry.isDirectory() ? ignoredDirectories.includes(entry.name) ? [] : walk(path.join(dir, entry.name)) :
      /\.tsx?$/.test(entry.name) ? [path.join(dir, entry.name)] : []);
  const files = walk(root);
  const known = new Set(files);
  const graph = new Map();
  function resolve(file, source) {
    const alias = Object.keys(aliases).find(prefix => source.startsWith(prefix));
    const base = alias ? path.resolve(aliases[alias], source.slice(alias.length)) :
      source.startsWith('.') ? path.resolve(path.dirname(file), source) : undefined;
    if (!base) return;
    // Backend Node ESM imports .js while source files are .ts.
    const sourceBase = base.replace(/\.(?:js|jsx)$/, '');
    return [base, sourceBase + '.ts', sourceBase + '.tsx', path.join(base, 'index.ts'), path.join(base, 'index.tsx')].find(candidate => known.has(candidate));
  }
  for (const file of files) {
    const ast = ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
    const edges = new Set();
    const add = source => { if (source && ts.isStringLiteralLike(source)) { const target = resolve(file, source.text); if (target) edges.add(target); } };
    function visitAst(node) {
      if (ts.isImportDeclaration(node)) {
        const clause = node.importClause;
        const bindings = clause?.namedBindings;
        const onlyTypes = clause?.isTypeOnly || (!clause?.name && bindings && ts.isNamedImports(bindings) && bindings.elements.length > 0 && bindings.elements.every(entry => entry.isTypeOnly));
        if (!onlyTypes) add(node.moduleSpecifier);
      } else if (ts.isExportDeclaration(node)) {
        const onlyTypes = node.isTypeOnly || (node.exportClause && ts.isNamedExports(node.exportClause) && node.exportClause.elements.length > 0 && node.exportClause.elements.every(entry => entry.isTypeOnly));
        if (!onlyTypes) add(node.moduleSpecifier);
      } else if (ts.isImportEqualsDeclaration(node) && !node.isTypeOnly && ts.isExternalModuleReference(node.moduleReference)) {
        add(node.moduleReference.expression);
      } else if (ts.isCallExpression(node) && (node.expression.kind === ts.SyntaxKind.ImportKeyword || ts.isIdentifier(node.expression) && node.expression.text === 'require')) {
        add(node.arguments[0]);
      }
      ts.forEachChild(node, visitAst);
    }
    visitAst(ast);
    graph.set(file, [...edges]);
  }
  const active = new Set(), done = new Set();
  function visit(file, stack = []) {
    if (active.has(file)) throw new Error('Циклическая зависимость: ' + [...stack, file].map(value => path.relative(root, value)).join(' → '));
    if (done.has(file)) return;
    active.add(file);
    for (const target of graph.get(file) ?? []) visit(target, [...stack, file]);
    active.delete(file); done.add(file);
  }
  for (const file of files) visit(file);
  return { fileCount: files.length };
}
module.exports = { checkImportCycles };
