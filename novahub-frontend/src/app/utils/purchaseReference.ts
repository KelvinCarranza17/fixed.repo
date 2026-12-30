/** Cómo se nombra una compra al pagarla: por el pedido del proveedor; sin pedido, por la recepción. */
export function purchaseReference(orderCode?: string | null, receiptNumber?: string | null): string {
  const code = String(orderCode || '').trim();
  if (code) return `Pedido ${code}`;
  return receiptNumber ? `Recepción ${receiptNumber}` : '';
}
