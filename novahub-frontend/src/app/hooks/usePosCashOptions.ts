import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../contexts/AuthContext';
import { cajaService } from '../services/caja.service';

export const posCashOptionsKey = (tenantId?: string) => ['caja', 'pos-options', tenantId] as const;

export function usePosCashOptions() {
  const { user } = useAuth();
  return useQuery({
    queryKey: posCashOptionsKey(user?.clientTenantId || user?.tenantId),
    queryFn: () => cajaService.getPosOptions(),
  });
}
