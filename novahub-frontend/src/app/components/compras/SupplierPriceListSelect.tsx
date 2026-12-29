import { cn } from '../ui/utils';
import type { SupplierListForOrder } from '../../services/supplier-price-lists.service';
import { findListPrice } from '../../utils/supplierPriceList';

interface Props {
  lists: SupplierListForOrder[];
  productId?: string | null;
  variantId?: string | null;
  value?: string | null;
  /** Permite dejar la línea sin lista aunque exista precio (edición manual activa). */
  allowNone: boolean;
  disabled?: boolean;
  className?: string;
  onChange: (listId: string | null) => void;
}

/** Selector de lista de la línea: solo ofrece las vinculadas al proveedor de la orden. */
export function SupplierPriceListSelect({ lists, productId, variantId, value, allowNone, disabled, className, onChange }: Props) {
  const priced = lists.filter((list) => findListPrice(list, productId, variantId));
  const savedElsewhere = value && !lists.some((list) => list.id === value);
  return (
    <select aria-label="Lista de precios del proveedor" value={value || ''} disabled={disabled || !productId || lists.length === 0}
      onChange={(event) => onChange(event.target.value || null)}
      className={cn('h-9 w-full min-w-0 max-w-full rounded-lg border border-border bg-background px-2 text-xs text-foreground focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-60', className)}>
      {(!value || allowNone || priced.length === 0) && <option value="">{lists.length === 0 ? 'Proveedor sin listas' : priced.length === 0 ? 'Sin precio en sus listas' : 'Sin lista'}</option>}
      {savedElsewhere && <option value={value}>Lista guardada en la orden</option>}
      {lists.map((list) => (
        <option key={list.id} value={list.id} disabled={!findListPrice(list, productId, variantId)}>
          {list.name}{list.isPrimary ? ' · principal' : ''}{findListPrice(list, productId, variantId) ? '' : ' (sin precio)'}
        </option>
      ))}
    </select>
  );
}
