const { randomUUID } = require('node:crypto');
async function expiryFixture(c, terms, { past = true, userId, maxAttempts = 3, at } = {}) {
  return c.$transaction(async tx => {
    const user = userId ? { id: userId } : await tx.user.create({ data: { displayName: 'R06 fixture' } });
    const item = await tx.inventoryItem.findFirstOrThrow({ where: { status: 'in_service', assignedCellId: { not: null }, product: { published: true }, claims: { none: { releasedAt: null } } }, orderBy: { id: 'asc' },
      include: { product: { include: { kit: { orderBy: { position: 'asc' } }, tariffs: true } }, assignedCell: { include: { locker: { include: { pickupPoint: true } } } } } });
    const cell = item.assignedCell; const point = cell.locker.pickupPoint;
    const tariff = item.product.tariffs.find(row => row.periodCode === 'hour' && row.active);
    const [clock] = await tx.$queryRaw`SELECT date_trunc('milliseconds',clock_timestamp()) AS now`;
    const now = at ?? new Date(+clock.now - (past ? 600000 : 0));
    const snapshot = { version: 1,
      inventoryItem: { id: item.id, productId: item.productId, displayCode: item.displayCode, name: item.product.name, description: item.product.description, conditionLabel: item.conditionLabel, conditionDetails: item.conditionDetails },
      kit: item.product.kit.map(({ name, quantity, position }) => ({ name, quantity, position })),
      pickupPoint: { id: point.id, name: point.name, address: point.address }, cell: { id: cell.id, number: cell.number },
      tariff: { id: tariff.id, revision: tariff.revision, periodCode: 'hour', durationMinutes: 60, amountMinor: tariff.amountMinor, currency: 'RUB' }, terms: { version: terms.version, hash: terms.hash, text: terms.text } };
    const [hash] = await tx.$queryRaw`SELECT rental_catalog_fingerprint(${JSON.stringify(snapshot)}::jsonb) AS hash`;
    const quote = await tx.rentalQuote.create({ data: { userId: user.id, inventoryItemId: item.id, productId: item.productId, cellId: cell.id, pickupPointId: point.id,
      tariffId: tariff.id, tariffRevision: tariff.revision, periodCode: 'hour', durationMinutes: 60, amountMinor: tariff.amountMinor, currency: 'RUB', catalogFingerprint: hash.hash,
      termsVersion: terms.version, termsHash: terms.hash, snapshot, createdAt: now, expiresAt: new Date(+now + 120000) } });
    const rental = await tx.rental.create({ data: { quoteId: quote.id, userId: user.id, inventoryItemId: item.id, productId: item.productId, cellId: cell.id, pickupPointId: point.id,
      periodCode: 'hour', durationMinutes: 60, amountMinor: tariff.amountMinor, currency: 'RUB', termsVersion: terms.version, termsHash: terms.hash, snapshot,
      termsAcceptedAt: now, reservedAt: now, reservationExpiresAt: new Date(+now + 300000), createdAt: now, updatedAt: now } });
    await tx.inventoryClaim.create({ data: { rentalId: rental.id, inventoryItemId: item.id, cellId: cell.id, createdAt: now } });
    await tx.rentalEvent.create({ data: { rentalId: rental.id, sequence: 1, type: 'reservation_created', toStatus: 'reserved', actorKind: 'user', actorUserId: user.id, occurredAt: now, effectiveAt: now } });
    const job = await tx.rentalJob.create({ data: { rentalId: rental.id, kind: 'reservation_expire', expectedVersion: 1, expectedDeadline: rental.reservationExpiresAt, runAt: rental.reservationExpiresAt, maxAttempts, createdAt: now, updatedAt: now } });
    const request = await tx.rentalRequest.create({ data: { userId: user.id, operation: 'create_rental', idempotencyKey: randomUUID(), requestHash: 'a'.repeat(64), rentalId: rental.id, outcome: 'succeeded', httpStatus: 201, responseBody: { rentalId: rental.id }, createdAt: now, completedAt: now } });
    return { user, item, cell, point, rental, quote, job, request };
  });
}
module.exports = { expiryFixture };
