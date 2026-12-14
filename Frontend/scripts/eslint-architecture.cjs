const path = require('node:path');
const root = path.resolve(__dirname, '..', 'src');
const normalize = value => value.replaceAll('\\', '/').replace(/\.(?:[cm]?[jt]sx?)$/, '');
function typeOnly(node) {
  return node.importKind === 'type' || node.exportKind === 'type' ||
    (node.specifiers?.length > 0 && node.specifiers.every(s => s.importKind === 'type' || s.exportKind === 'type'));
}
module.exports = {
  rules: {
    boundaries: {
      meta: { type: 'problem', schema: [], messages: { boundary: '{{message}}' } },
      create(context) {
        const file = normalize(path.relative(root, context.filename));
        function check(node, source = node.source) {
          if (typeof source?.value !== 'string') return;
          const value = source.value;
          const target = value.startsWith('@/') ? normalize(path.normalize(value.slice(2))) : value.startsWith('.') || path.isAbsolute(value) ?
            normalize(path.relative(root, path.resolve(path.dirname(context.filename), value))) : null;
          if (/^features\/rentals\/model\//.test(file) && !file.endsWith('/rental-provider') && !typeOnly(node) && /^(react|react-native|expo)(?:[-/]|$)/.test(value)) {
            context.report({ node, messageId: 'boundary', data: { message: 'Чистая модель аренды не должна зависеть от UI, сети или хуков.' } });
            return;
          }
          if (!target) return;
          let message;
          if (/^\.\.(?:\/|$)/.test(target) && !/^\.\.\/assets(?:\/|$)/.test(target)) message = 'Исходный код frontend не импортирует файлы вне Frontend/src.';
          if (file.startsWith('shared/') && /^(features|entities|core|app)(?:\/|$)/.test(target)) message = 'shared не может зависеть от верхних слоёв.';
          if (file.startsWith('entities/') && /^(features|core|app)(?:\/|$)/.test(target)) message = 'entities может зависеть только от shared и entities.';
          if (file.startsWith('features/') && /^(core|app)(?:\/|$)/.test(target)) message = 'features не может зависеть от core или app.';
          if (file.startsWith('core/') && /^app(?:\/|$)/.test(target)) message = 'core не может зависеть от маршрутов app.';
          const own = file.match(/^(features|entities)\/([^/]+)/)?.[0];
          const destination = target.match(/^(features|entities)\/([^/]+)/)?.[0];
          if (destination && own !== destination && target !== destination && target !== destination + '/index') message = 'Используйте публичный index.ts модуля ' + destination + '.';
          if (own && destination === own && (target === own || target === own + '/index') && file !== own + '/index') message = 'Внутри модуля используйте прямые относительные импорты вместо собственного index.ts.';
          if (/^features\/rentals\/model\//.test(file) && !file.endsWith('/rental-provider') && !typeOnly(node) &&
            (/^(react|react-native|expo)(?:[-/]|$)/.test(value) || /\/(api|components|screens|hooks)(?:\/|$)/.test(target))) message = 'Чистая модель аренды не должна зависеть от UI, сети или хуков.';
          if (message) context.report({ node, messageId: 'boundary', data: { message } });
        }
        return {
          ImportDeclaration: node => check(node),
          ExportNamedDeclaration: node => check(node),
          ExportAllDeclaration: node => check(node),
          TSImportEqualsDeclaration: node => check(node, node.moduleReference?.expression),
          ImportExpression: node => check(node, node.source),
          CallExpression: node => { if (node.callee.type === 'Identifier' && node.callee.name === 'require') check(node, node.arguments[0]); },
        };
      },
    },
  },
};
