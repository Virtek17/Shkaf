import { useApiResource } from '../../../shared/hooks/use-api-resource';
import { useCallback, useContext } from 'react';
import { PickupPointContext } from '../model/pickup-point-context';
export function usePickupPoints() {
 const state = useContext(PickupPointContext);
 if (!state) throw new Error('PickupPointProvider is required');
 return state;
}

export function usePickupPoint(id: string | undefined) {
 const { repository } = usePickupPoints();
 const load = useCallback((signal: AbortSignal) => id ? repository.find(id, signal) : Promise.resolve(undefined), [repository, id]);
 return useApiResource(id ?? '', load);
}
