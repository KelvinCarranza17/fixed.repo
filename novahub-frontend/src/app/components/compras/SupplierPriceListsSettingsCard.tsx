import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { useAuth } from '../../contexts/AuthContext';
import { getApiErrorMessage } from '../../services/api';
import { supplierPriceListsService, type PurchaseGeneralSettings } from '../../services/supplier-price-lists.service';
import { usePurchaseGeneralSettings } from '../../hooks/usePurchaseGeneralSettings';
import { Card, CardContent } from '../ui/card';
import { Switch } from '../ui/switch';

type ToggleKey = 'supplierPriceListsEnabled' | 'supplierPriceManualEdit' | 'costPerPurchaseEnabled' | 'payOnlyLinkedInvoices' | 'deferPaymentAccounting' | 'deferPurchaseAccounting';

const OPTIONS: Array<{ key: ToggleKey; title: string; help: string; requires?: ToggleKey }> = [
  {
    key: 'supplierPriceListsEnabled',
    title: 'Listas de precios de proveedor',
    help: 'Agrega la pestaña de listas, permite vincularlas a proveedores y elegirlas en cada línea de la orden de compra. Reemplaza a «Precios semanales».',
  },
  {
    key: 'supplierPriceManualEdit',
    title: 'Permitir cambiar a mano el precio de la lista',
    help: 'Apagado, el precio de una línea con lista queda bloqueado.',
    requires: 'supplierPriceListsEnabled',
  },
  {
    key: 'costPerPurchaseEnabled',
    title: 'Costo por pedido (sin promediar)',
    help: 'Cada recepción conserva su costo. Cambia inventario, kárdex, contabilidad y reportes desde que se enciende; no recalcula lo anterior. Al apagarlo se vuelve a promediar lo que quede.',
  },
  {
    key: 'payOnlyLinkedInvoices',
    title: 'Pagar solo recepciones con factura vinculada',
    help: 'En Recepciones, «Pagar» aparece únicamente cuando la factura ya está vinculada, y las compras se muestran por su número de pedido. Los anticipos y abonos al saldo siguen disponibles en Pagos realizados.',
  },
  {
    key: 'deferPurchaseAccounting',
    title: 'Contabilizar las compras cuando yo decida',
    help: 'La cuenta por pagar de la recepción queda en borrador hasta usar «Enviar a contabilizar» en Recepciones, con el número de factura ya vinculado. Si un pago se envía antes, la deuda se contabiliza junto con él, primero.',
  },
  {
    key: 'deferPaymentAccounting',
    title: 'Contabilizar los pagos cuando yo decida',
    help: 'El pago se registra y mueve saldos y bancos, pero su asiento queda en borrador hasta usar «Enviar a contabilizar» en Pagos realizados, donde puedes revisar y cambiar las cuentas.',
  },
];

export function SupplierPriceListsSettingsCard() {
  const { user } = useAuth();
  const { query, queryKey } = usePurchaseGeneralSettings();
  const queryClient = useQueryClient();
  const [saving, setSaving] = useState(false);
  const isAdmin = user?.isTenantAdmin === true;

  const save = async (changes: Partial<PurchaseGeneralSettings>) => {
    setSaving(true);
    try {
      queryClient.setQueryData(queryKey, await supplierPriceListsService.saveSettings(changes));
      toast.success('Configuración guardada.');
    } catch (error) {
      toast.error(getApiErrorMessage(error, 'No se pudo guardar la opción.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card className="rounded-2xl border-border/60">
      <CardContent className="divide-y divide-border/60 py-2">
        {OPTIONS.filter((option) => !option.requires || query.data?.[option.requires]).map((option) => (
          <div key={option.key} className="flex items-start justify-between gap-4 py-4">
            <label htmlFor={option.key} className="min-w-0 cursor-pointer">
              <span className="block text-sm font-semibold">{option.title}</span>
              <span className="mt-1 block text-sm leading-6 text-muted-foreground">{option.help}</span>
            </label>
            <Switch id={option.key} className="mt-1 shrink-0" checked={query.data?.[option.key] === true}
              disabled={!isAdmin || saving || !query.data} onCheckedChange={(value) => void save({ [option.key]: value })} />
          </div>
        ))}
        {query.data?.costPerPurchaseEnabled && (
          <div className="flex min-w-0 flex-col gap-2 py-4">
            <label htmlFor="costAssignmentMode" className="text-sm font-semibold">Qué costo toma la venta</label>
            <select id="costAssignmentMode" value={query.data.costAssignmentMode} disabled={!isAdmin || saving}
              onChange={(event) => void save({ costAssignmentMode: event.target.value as PurchaseGeneralSettings['costAssignmentMode'] })}
              className="h-10 w-full max-w-md rounded-xl border border-border bg-background px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50">
              <option value="ORDER_THEN_FIFO">Pedido de la remisión; si no hay, el más antiguo</option>
              <option value="FIFO">Siempre el más antiguo (PEPS)</option>
            </select>
          </div>
        )}
        {!isAdmin && <p className="py-3 text-xs text-muted-foreground">Solo el administrador puede cambiar estas opciones.</p>}
        {query.isError && <p role="alert" className="py-3 text-sm text-destructive">{getApiErrorMessage(query.error, 'No se pudo cargar la configuración.')}</p>}
      </CardContent>
    </Card>
  );
}
