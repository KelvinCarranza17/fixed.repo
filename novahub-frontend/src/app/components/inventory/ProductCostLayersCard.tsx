import { Card } from '../ui/card';
import { CurrencyValuationAmount } from '../ui/CurrencyValuation';
import { formatQuantityNumber } from '../../utils/currency';

interface CostLayer {
  id: string;
  date: string;
  warehouseName: string | null;
  purchaseOrderNumber: string | null;
  supplierOrderCode: string | null;
  supplierName: string | null;
  available: number;
  unitCost: number;
}

/** Costo por pedido: cuánto queda de cada compra y a qué costo. */
export function ProductCostLayersCard({ costLayers, baseCurrency }: { costLayers: { min: number; max: number; layers: CostLayer[] }; baseCurrency: string }) {
  const amount = (value: number) => <CurrencyValuationAmount amount={value} sourceCurrency={baseCurrency} className="text-sm" />;
  return (
    <Card className="min-w-0 gap-3 p-4">
      <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-2">
        <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground">Costo por pedido</p>
        <p className="flex flex-wrap items-center gap-1 text-sm text-muted-foreground">
          {amount(costLayers.min)}{costLayers.max !== costLayers.min && <>–{amount(costLayers.max)}</>}
        </p>
      </div>
      <ul className="divide-y divide-border/60">
        {costLayers.layers.map((layer) => (
          <li key={layer.id} className="flex min-w-0 flex-wrap items-center justify-between gap-2 py-2">
            <div className="min-w-0">
              <p className="text-sm font-semibold [overflow-wrap:anywhere]">
                {layer.purchaseOrderNumber
                  ? [layer.purchaseOrderNumber, layer.supplierOrderCode && `Pedido ${layer.supplierOrderCode}`].filter(Boolean).join(' · ')
                  : 'Existencia sin orden de compra'}
              </p>
              <p className="text-xs text-muted-foreground [overflow-wrap:anywhere]">
                {[layer.supplierName, layer.warehouseName, new Date(layer.date).toLocaleDateString('es-NI')].filter(Boolean).join(' · ')}
              </p>
            </div>
            <div className="shrink-0 text-right">
              {amount(layer.unitCost)}
              <p className="text-xs text-muted-foreground">{formatQuantityNumber(layer.available, true)} disponibles</p>
            </div>
          </li>
        ))}
      </ul>
    </Card>
  );
}
