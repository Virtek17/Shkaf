import { ApiError, apiRequest } from '../../../shared/api/client';
import { AppError } from '../../../shared/diagnostics/app-error';
import type { PickupPoint } from '../model/pickup-point';
import type { PickupPointRepository } from './pickup-point-repository';

function invalidResponse(): never {
  throw new AppError('Не удалось прочитать пункты выдачи. Попробуйте ещё раз.', 'http');
}
function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
function isCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}
function parsePoint(value: unknown): PickupPoint {
  if (!isRecord(value)) return invalidResponse();
  const { id, name, address, hoursText, status, unavailableReason, inventory } = value;
  if (typeof id !== 'string' || !id || typeof name !== 'string' ||
      typeof address !== 'string' || typeof hoursText !== 'string' ||
      (status !== 'available' && status !== 'unavailable') ||
      (unavailableReason !== null && typeof unavailableReason !== 'string') ||
      !isRecord(inventory)) return invalidResponse();
  const { availableCount, totalCount, categories } = inventory;
  if (!isCount(availableCount) || !isCount(totalCount) || availableCount > totalCount ||
      !Array.isArray(categories) ||
      !categories.every(category => category === 'technology' || category === 'leisure')) return invalidResponse();
  return {
    id, name, address, hours: hoursText, status,
    unavailableReason: unavailableReason ?? undefined,
    inventory: { availableCount, totalCount, categories },
  };
}

/** Public S03 response is validated at the boundary; failed requests never use demo data. */
export const httpPickupPointRepository: PickupPointRepository = {
  async find(id, signal) {
    try { return parsePoint(await apiRequest<unknown>(`/api/v1/pickup-points/${encodeURIComponent(id)}`, { signal })); }
    catch (error) {
      if (error instanceof ApiError && error.status === 404) return undefined;
      throw error;
    }
  },
  async list(signal) {
    const response = await apiRequest<unknown>('/api/v1/pickup-points', { signal });
    if (!isRecord(response) || !Array.isArray(response.items)) return invalidResponse();
    const points = response.items.map(parsePoint);
    if (new Set(points.map(point => point.id)).size !== points.length) return invalidResponse();
    return points;
  },
};
