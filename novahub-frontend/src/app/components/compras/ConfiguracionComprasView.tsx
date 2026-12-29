import { AccountLinkSwitchCard } from '../contabilidad/AccountLinking';
import { SupplierPriceListsSettingsCard } from './SupplierPriceListsSettingsCard';

export function ConfiguracionComprasView() {
  return (
    <div className="space-y-4">
      <div>
        <h2 className="nh-module-title">Configuración de compras</h2>
        <p className="text-sm text-muted-foreground">Reglas generales del módulo de Compras.</p>
      </div>
      <SupplierPriceListsSettingsCard />
      <AccountLinkSwitchCard kind="suppliers" />
    </div>
  );
}
