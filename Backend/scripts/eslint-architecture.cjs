const path = require('node:path');
const root = path.resolve(__dirname, '..', 'src');
const normalize = value => value.replaceAll('\\', '/').replace(/\.(?:[cm]?[jt]sx?)$/, '');
const readProjections = new Set(['modules/catalog/products.query', 'modules/locations/pickup-points.query']);

module.exports = {
  rules: {
    boundaries: {
      meta: { type: 'problem', schema: [], messages: { boundary: '{{message}}' } },
      create(context) {
        const file = normalize(path.relative(root, context.filename));
        function check(node, source = node.source) {
          if (typeof source?.value !== 'string') return;
          const value = source.value;
          const target = value.startsWith('.') || path.isAbsolute(value) ? normalize(path.relative(root, path.resolve(path.dirname(context.filename), value))) : null;
          const own = file.match(/^modules\/([^/]+)/)?.[0];
          const destination = target?.match(/^modules\/([^/]+)/)?.[0];
          const domain = /^modules\/[^/]+\/domain(?:\/|$)/.test(file);
          let message;
          if (/^(react(?:-native)?|expo)(?:[-/]|$)/.test(value) || value.startsWith('@/') || target?.startsWith('../')) message = 'Backend не импортирует frontend или файлы вне Backend/src.';
          if (/^(common|database|config)\//.test(file) && /^(modules|health)(?:\/|$)/.test(target ?? '')) message = 'Общая инфраструктура не зависит от бизнес-модулей.';
          if (target && !['main', 'create-app', 'app.module'].includes(file) && /^(main|create-app|app.module)$/.test(target)) message = 'Точка сборки приложения не импортируется нижними слоями.';
          if (destination && own && destination !== own && target !== destination + '/index') message = 'Другой backend-модуль доступен только через его index.ts.';
          if (own && target && /^(database|generated)(?:\/|$)/.test(target) &&
              !readProjections.has(file) && !/^modules\/[^/]+\/infrastructure\//.test(file) &&
              !(file.endsWith('.module') && target === 'database/database.module')) message = 'БД доступна инфраструктуре модуля и явно перечисленным read-проекциям.';
          if (domain && ((!target && !value.startsWith('.')) || /^(@nestjs|@prisma)(?:\/|$)/.test(value) || /^(pg|axios)(?:\/|$)/.test(value) ||
              /^(database|generated|common\/http)(?:\/|$)/.test(target ?? '') ||
              /^modules\/[^/]+\/(infrastructure|application|controllers)(?:\/|$)/.test(target ?? ''))) message = 'Domain не зависит от HTTP, DI-фреймворка, SDK или инфраструктуры.';
          if (message) context.report({ node, messageId: 'boundary', data: { message } });
        }
        return {
          ImportDeclaration: node => check(node), ExportNamedDeclaration: node => check(node),
          ExportAllDeclaration: node => check(node),
          TSImportEqualsDeclaration: node => check(node, node.moduleReference?.expression),
          ImportExpression: node => check(node, node.source),
          CallExpression: node => { if (node.callee.type === 'Identifier' && node.callee.name === 'require') check(node, node.arguments[0]); },
        };
      },
    },
  },
};
