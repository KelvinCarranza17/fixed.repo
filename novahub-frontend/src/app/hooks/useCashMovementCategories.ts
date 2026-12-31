import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../contexts/AuthContext';
import { cajaService } from '../services/caja.service';

export const cashMovementCategoriesKey = (tenantId?: string) => ['caja', 'movement-categories', tenantId] as const;

export function useCashMovementCategories(enabled = true) {
  const { user } = useAuth();
  return useQuery({
    queryKey: cashMovementCategoriesKey(user?.clientTenantId || user?.tenantId),
    queryFn: () => cajaService.getMovementCategories(),
    enabled,
  });
}
