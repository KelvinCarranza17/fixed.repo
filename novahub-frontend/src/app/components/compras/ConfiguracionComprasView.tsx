import { AccountLinkSwitchCard } from '../contabilidad/AccountLinking';
import { PriceListReminderCard } from './PriceListReminderCard';
import { SupplierPriceListsSettingsCard } from './SupplierPriceListsSettingsCard';

export function ConfiguracionComprasView() {
  return (
    <div className="space-y-4">
      <div>
        <h2 className="nh-module-title">Configuración</h2>
        <p className="text-sm text-muted-foreground">Reglas generales del módulo de Compras.</p>
      </div>
      <SupplierPriceListsSettingsCard />
      <PriceListReminderCard />
      <AccountLinkSwitchCard kind="suppliers" />
    </div>
  );
}
