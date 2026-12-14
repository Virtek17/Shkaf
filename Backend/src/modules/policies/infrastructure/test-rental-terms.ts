import { createHash } from 'node:crypto';
export interface RentalTerms { version: string; hash: string; text: string; mode: 'test'; }
const text = [
  'Тестовые условия Бери. Версия pilot-test-v1.',
  'Это сценарий разработки: реальных списаний и открытия физического шкафа нет.',
  'Котировка действует две минуты и не закрепляет вещь. Цена и доступность проверяются при подтверждении.',
  'После создания брони её условия фиксируются. На тестовую оплату предусмотрено пять минут, на получение после её подтверждения — десять минут.',
  'После подтверждённого открытия на проверку комплекта даётся пять минут. Подтверждение запускает аренду, своевременная проблема передаётся на разбор, молчание запускает аренду с дедлайна проверки.',
  'Возврат предусмотрен в исходную ячейку. Штрафы, реальные платежи и окончательные условия сервиса этим текстом не устанавливаются.',
].join('\n');
export const testRentalTerms: Readonly<RentalTerms> = Object.freeze({ version: 'pilot-test-v1', text, hash: createHash('sha256').update(text).digest('hex'), mode: 'test' });
if (testRentalTerms.hash !== 'e411493b96c32b42ebc01f121248734ca804c8bfe3a4821978e453f7c9fec697') throw new Error('Published test terms changed without a new version');
export function readRentalTerms(env: NodeJS.ProcessEnv): Readonly<RentalTerms> | null {
  if (env.RENTAL_TEST_TERMS_ENABLED !== undefined && !['true', 'false'].includes(env.RENTAL_TEST_TERMS_ENABLED)) throw new Error('RENTAL_TEST_TERMS_ENABLED must be true or false');
  if (env.NODE_ENV === 'production' || env.RENTAL_TEST_TERMS_ENABLED === 'false') return null;
  return testRentalTerms;
}
