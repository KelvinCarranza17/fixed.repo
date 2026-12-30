import { useEnabledTenantFeatures } from './useEnabledTenantFeatures';

/** El arqueo de cobranza se habilita por empresa desde NovaHub (Invercredith y la demo). */
export function useCollectionCountEnabled() {
  return useEnabledTenantFeatures().has('FORCE_SALES_COLLECTION_COUNT');
}
