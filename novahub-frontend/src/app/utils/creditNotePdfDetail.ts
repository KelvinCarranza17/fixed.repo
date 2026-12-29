/**
 * Detalle que se imprime en una nota de crédito (internamente `SalesReturn`): de qué tipo es y por qué se emitió.
 * Sin productos (pérdida, descuento o cupón) se arma una línea; con productos el tipo y el motivo van en las notas.
 */
export function withCreditNotePdfDetail(record: any, formatAmount: (amount: number, currency?: any, rate?: number) => string): any {
  if (!record || record.creditNoteDetailed) return record;
  const items: any[] = Array.isArray(record.items) ? record.items : [];
  const adjustments: any[] = Array.isArray(record.priceAdjustments) ? record.priceAdjustments : [];
  const reason = String(record.reason || '').trim();
  const invoiceNumber = record.invoice?.number || record.invoiceNumber;
  const invoiceText = invoiceNumber ? `Factura origen: ${invoiceNumber}` : '';
  const money = (amount: unknown) => formatAmount(Number(amount || 0), record.currency, record.exchangeRate);
  // El portal público no envía el tipo ni la factura: ahí no se puede distinguir un cupón de un descuento.
  const knowsOrigin = record.kind !== undefined || record.invoiceId !== undefined || record.invoice !== undefined;

  let type = '';
  if (record.kind === 'LOSS') {
    const assumedBy = record.lossAssumedBy === 'DRIVER'
      ? `el conductor${record.driverName ? ` ${record.driverName}` : ''}`
      : record.lossAssumedBy === 'COMPANY' ? 'la empresa' : '';
    type = `Pérdida de producto${assumedBy ? ` · La asume ${assumedBy}` : ''}`;
  } else if (items.length) {
    type = record.isPartial === undefined ? 'Devolución de productos' : `Devolución ${record.isPartial ? 'parcial' : 'total'} de productos`;
  } else if (adjustments.length) {
    type = 'Descuento de precio';
  } else if (record.kind === 'DISCOUNT' || (record.kind !== 'COUPON' && (record.invoiceId || invoiceNumber))) {
    type = 'Descuento';
  } else if (knowsOrigin) {
    type = 'Cupón · Saldo a favor del cliente';
  }

  const detail = [type && `Tipo: ${type}`, invoiceText, reason && `Motivo: ${reason}`].filter(Boolean).join(' · ');
  const line = (id: unknown, description: string, quantity: number, total: number) => ({ id, description, quantity, unitPrice: total / quantity, total });
  const lines = items.length
    ? items
    : adjustments.length
      ? adjustments.map((entry, index) => line(
        entry.invoiceItemId || index,
        `${entry.description} · Descuento de precio: ${money(entry.oldPrice)} → ${money(entry.newPrice)}${reason ? ` · Motivo: ${reason}` : ''}`,
        Number(entry.quantity) || 1,
        Number(entry.amount || 0),
      ))
      : [line(record.id, detail || 'Nota de crédito', 1, Number(record.total || 0))];

  return { ...record, creditNoteDetailed: true, items: lines, notes: items.length ? [record.notes, detail].filter(Boolean).join('\n') : record.notes };
}
