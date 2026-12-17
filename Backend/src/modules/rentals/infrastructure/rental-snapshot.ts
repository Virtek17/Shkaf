import { createHash } from 'node:crypto';
import type { Prisma, Rental } from '../../../generated/prisma/client.js';
import type { RentalSnapshot } from '../domain/own-rentals.js';
import { periodMinutes } from '../domain/quote.js';

function check(valid: boolean): asserts valid {
  if (!valid) throw new Error('RENTAL_SNAPSHOT_INTEGRITY');
}

function fields(value: Prisma.JsonValue | undefined, ...keys: string[]): Prisma.JsonObject {
  check(value !== null && typeof value === 'object' && !Array.isArray(value));
  check(Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key)));
  return value;
}

function text(value: unknown, maxLength?: number): string {
  check(typeof value === 'string');
  // PostgreSQL length(text) counts Unicode code points, not UTF-16 code units.
  if (maxLength !== undefined) {
    check(value.length > 0 && (value.length <= maxLength ||
      (value.length <= 2 * maxLength && Array.from(value).length <= maxLength)));
  }
  return value;
}

function integer(value: unknown, min: number): number {
  check(typeof value === 'number' && Number.isInteger(value) && value >= min && value <= 2147483647);
  return value;
}

function uuid(value: unknown): string {
  check(typeof value === 'string' && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(value));
  return value;
}

function readKit(value: Prisma.JsonValue | undefined): RentalSnapshot['kit'] {
  check(Array.isArray(value) && value.length <= 1000);
  const positions = new Set<number>();
  return value.map(entry => {
    const item = fields(entry, 'name', 'quantity', 'position');
    const position = integer(item.position, 0);
    check(!positions.has(position));
    positions.add(position);
    return { name: text(item.name, 500), quantity: integer(item.quantity, 1), position };
  });
}

// Keep the v1 storage contract aligned with rental_snapshot_valid in R03.
export function readRentalSnapshot(rental: Rental): RentalSnapshot {
  const snapshot = fields(rental.snapshot, 'version', 'inventoryItem', 'kit', 'pickupPoint', 'cell', 'tariff', 'terms');
  check(snapshot.version === 1 && rental.snapshotVersion === snapshot.version);
  const item = fields(snapshot.inventoryItem, 'id', 'productId', 'displayCode', 'name', 'description', 'conditionLabel', 'conditionDetails');
  const point = fields(snapshot.pickupPoint, 'id', 'name', 'address');
  const cell = fields(snapshot.cell, 'id', 'number');
  const tariff = fields(snapshot.tariff, 'id', 'revision', 'periodCode', 'durationMinutes', 'amountMinor', 'currency');
  const terms = fields(snapshot.terms, 'version', 'hash', 'text');

  check(uuid(item.id) === rental.inventoryItemId && uuid(item.productId) === rental.productId);
  check(uuid(point.id) === rental.pickupPointId && uuid(cell.id) === rental.cellId);
  const periodCode = rental.periodCode === 'three_hours' ? 'three-hours' : rental.periodCode;
  check(tariff.periodCode === periodCode && Object.hasOwn(periodMinutes, periodCode));
  check(tariff.durationMinutes === periodMinutes[periodCode] && tariff.durationMinutes === rental.durationMinutes);
  check(integer(tariff.amountMinor, 0) === rental.amountMinor);
  check(tariff.currency === 'RUB' && tariff.currency === rental.currency);
  const termsText = text(terms.text, 100000);
  check(text(terms.version, 100) === rental.termsVersion && terms.hash === rental.termsHash);
  check(createHash('sha256').update(termsText).digest('hex') === rental.termsHash);

  return {
    version: snapshot.version,
    inventoryItem: {
      id: rental.inventoryItemId, productId: rental.productId, displayCode: text(item.displayCode),
      name: text(item.name, 500), description: text(item.description), conditionLabel: text(item.conditionLabel),
      conditionDetails: item.conditionDetails === null ? null : text(item.conditionDetails),
    },
    kit: readKit(snapshot.kit),
    pickupPoint: { id: rental.pickupPointId, name: text(point.name), address: text(point.address) },
    cell: { id: rental.cellId, number: text(cell.number) },
    tariff: {
      id: uuid(tariff.id), revision: integer(tariff.revision, 1), periodCode,
      durationMinutes: rental.durationMinutes, amountMinor: rental.amountMinor, currency: rental.currency,
    },
    terms: { version: rental.termsVersion, hash: rental.termsHash, text: termsText },
  };
}
