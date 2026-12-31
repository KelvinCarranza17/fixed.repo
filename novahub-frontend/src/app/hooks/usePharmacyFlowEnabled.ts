import { useEnabledTenantFeatures } from './useEnabledTenantFeatures';

/** Ajustes de factura, orden de compra y productos para farmacias (Ecofarma); se activa por sucursal desde NovaHub. */
export function usePharmacyFlowEnabled() {
  return useEnabledTenantFeatures().has('PHARMACY_SIMPLIFIED_FLOW');
}
