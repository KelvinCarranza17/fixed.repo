import { purchaseReference } from '../utils/purchaseReference';
import { usePurchaseGeneralSettings } from './usePurchaseGeneralSettings';

/** Con «Pagar solo recepciones con factura vinculada» la compra se nombra por el pedido del proveedor; sin él, por la recepción. */
export function usePurchaseReference() {
  const { payOnlyLinkedInvoices: usesOrderCode } = usePurchaseGeneralSettings();
  const orderCodeOf = (code?: string | null) => (usesOrderCode ? String(code || '').trim() : '');
  return {
    orderCodeOf,
    reference: (code?: string | null, receiptNumber?: string | null) => purchaseReference(orderCodeOf(code), receiptNumber),
  };
}
