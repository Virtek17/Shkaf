import type { PickupPointRepository } from '../api/pickup-point-repository';
import type { PickupPoint } from '../model/pickup-point';
// Демоданные: адреса и расписание нужно сверить перед запуском.
const points: PickupPoint[] = [
 { id: 'university', name: 'Университет', address: 'Главный корпус · 1 этаж', hours: 'Ежедневно · 08:00–22:00', status: 'available', inventory: { availableCount: 0, totalCount: 0, categories: [] } },
 { id: 'library', name: 'Библиотека', address: 'Холл · 1 этаж', hours: 'Ежедневно · 09:00–20:00', status: 'available', inventory: { availableCount: 0, totalCount: 0, categories: [] } },
 { id: 'sports', name: 'Спорткорпус', address: 'Холл · 1 этаж', hours: 'Ежедневно · 08:00–21:00', status: 'unavailable', unavailableReason: 'Техническое обслуживание. Выберите другой пункт.', inventory: { availableCount: 0, totalCount: 0, categories: [] } },
];
export const demoPickupPointRepository: PickupPointRepository = {
 async find(id, signal) { return (await demoPickupPointRepository.list(signal)).find(point => point.id === id); },
 async list(signal) { signal?.throwIfAborted(); return points.map(point => ({ ...point, inventory: { ...point.inventory, categories: [...point.inventory.categories] } })); },
};
