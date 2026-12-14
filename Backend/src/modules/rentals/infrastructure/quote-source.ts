import type { Prisma, TariffPeriod } from '../../../generated/prisma/client.js';
import { OperationError } from '../../../common/errors/operation-error.js';
import { readQuoteItem } from '../../inventory/index.js';
import { readQuoteProduct } from '../../catalog/index.js';
import type { RentalTerms } from '../../policies/index.js';
import { periodMinutes, type PeriodCode, type QuoteInput } from '../domain/quote.js';


const databasePeriod = (value: PeriodCode): TariffPeriod => value === 'three-hours' ? 'three_hours' : value;
export async function readQuoteSource(tx: Prisma.TransactionClient, input: QuoteInput, currentTerms: Readonly<RentalTerms> | null, reserve = false) {
    const item = await readQuoteItem(tx, input.inventoryItemId, reserve);
    if (!item) throw new OperationError('PRODUCT_NOT_FOUND');
    const { product, tariff } = await readQuoteProduct(tx, item.item.productId, databasePeriod(input.periodCode));
    if (!product?.published) throw new OperationError('PRODUCT_NOT_FOUND');
    if (!item.available || !item.location) throw new OperationError('ITEM_UNAVAILABLE');
    if (!tariff || tariff.durationMinutes !== periodMinutes[input.periodCode]) throw new OperationError('TARIFF_UNAVAILABLE');
    if (!currentTerms) throw new OperationError('SERVICE_UNAVAILABLE');
    const terms = currentTerms; const point = item.location.locker.pickupPoint;
    const snapshot = {
      version: 1,
      inventoryItem: { id: item.item.id, productId: product.id, displayCode: item.item.displayCode, name: product.name, description: product.description, conditionLabel: item.item.conditionLabel, conditionDetails: item.item.conditionDetails },
      kit: product.kit.map(({ name, quantity, position }) => ({ name, quantity, position })),
      pickupPoint: { id: point.id, name: point.name, address: point.address }, cell: { id: item.location.id, number: item.location.number },
      tariff: { id: tariff.id, revision: tariff.revision, periodCode: input.periodCode, durationMinutes: tariff.durationMinutes, amountMinor: tariff.amountMinor, currency: tariff.currency },
      terms: { version: terms.version, hash: terms.hash, text: terms.text },
    };
    const [hash] = await tx.$queryRaw<{ hash: string }[]>`SELECT rental_catalog_fingerprint(${JSON.stringify(snapshot)}::jsonb) AS hash`;
    return { item: item.item, cell: item.location, point, product, tariff, terms, snapshot, hash: hash.hash };
}
