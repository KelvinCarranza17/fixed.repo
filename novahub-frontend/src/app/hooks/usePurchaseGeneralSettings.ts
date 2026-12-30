import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../contexts/AuthContext';
import { supplierPriceListsService } from '../services/supplier-price-lists.service';

/** Interruptores de Compras de la empresa activa. Mientras cargan se consideran apagados. */
export function usePurchaseGeneralSettings() {
  const { user } = useAuth();
  const queryKey = ['purchases', 'general-settings', user?.tenantId];
  const query = useQuery({
    queryKey,
    queryFn: () => supplierPriceListsService.getSettings(),
    enabled: Boolean(user?.tenantId),
    retry: false,
  });
  return {
    queryKey,
    query,
    supplierPriceListsEnabled: query.data?.supplierPriceListsEnabled === true,
    supplierPriceManualEdit: query.data?.supplierPriceManualEdit === true,
    payOnlyLinkedInvoices: query.data?.payOnlyLinkedInvoices === true,
  };
}
