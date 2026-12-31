type CashLog = { type?: string; reference?: string | null; description?: string | null; amountNIO?: unknown; amountUSD?: unknown; paymentMethod?: string | null };

/** Empareja cada anulación con su venta del mismo turno. Una anulación de un turno anterior sigue siendo salida. */
export function splitVoidedSales<T extends CashLog>(logs: T[]): { counted: T[]; voided: Set<T> } {
  const voided = new Set<T>();
  for (const exit of logs) {
    if (exit.type !== 'EXIT' || !exit.reference || !/^Anulación de (factura|cobro) /.test(String(exit.description || ''))) continue;
    const sale = logs.find((log) => !voided.has(log) && log.type === 'SALE' && log.reference === exit.reference
      && String(log.paymentMethod || 'CASH') === String(exit.paymentMethod || 'CASH')
      && Number(log.amountNIO || 0) === Number(exit.amountNIO || 0) && Number(log.amountUSD || 0) === Number(exit.amountUSD || 0));
    if (!sale) continue;
    voided.add(sale);
    voided.add(exit);
  }
  return { counted: logs.filter((log) => !voided.has(log)), voided };
}
