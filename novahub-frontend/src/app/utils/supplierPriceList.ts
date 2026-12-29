import type { SupplierListForOrder } from '../services/supplier-price-lists.service';

type Target = { currency: string; exchangeRate: number; baseCurrency?: string };

export function findListPrice(list: SupplierListForOrder | undefined, productId?: string | null, variantId?: string | null) {
  return list?.items.find((item) => item.productId === productId && (item.variantId || '') === (variantId || ''));
}

/** Precio de la lista en la moneda de la orden (misma regla que aplica el servidor). */
export function listPriceInCurrency(item: { price: number; currency: string; exchangeRate: number }, target: Target) {
  const baseCurrency = target.baseCurrency || 'NIO';
  if (item.currency === target.currency) return item.price;
  const base = item.currency === baseCurrency ? item.price : item.price * (item.exchangeRate > 1 ? item.exchangeRate : target.exchangeRate);
  const value = target.currency === baseCurrency ? base : base / target.exchangeRate;
  return Math.round((value + Number.EPSILON) * 10_000) / 10_000;
}

/**
 * Pone lista y precio en las líneas marcadas con `listPending` (producto recién elegido, cambio de proveedor o de moneda).
 * La línea conserva la lista que ya tenía si aún sirve; si no, toma la principal del proveedor.
 */
export function applyPendingListPrices<T extends Record<string, any>>(items: T[], lists: SupplierListForOrder[], target: Target): T[] {
  return items.map((item) => {
    if (!item.listPending || !item.productId) return item;
    const list = lists.find((candidate) => candidate.id === item.supplierPriceListId)
      || lists.find((candidate) => candidate.isPrimary);
    const price = findListPrice(list, item.productId, item.variantId);
    if (!list || !price) return { ...item, listPending: false, supplierPriceListId: null };
    const unitPrice = listPriceInCurrency(price, target);
    const total = Math.round(Number(item.quantity || 0) * unitPrice * 100) / 100;
    return { ...item, listPending: false, supplierPriceListId: list.id, unitPrice, total };
  });
}
