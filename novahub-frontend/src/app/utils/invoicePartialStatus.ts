/** Factura con abono y saldo pendiente que no pasó a crédito. */
export function isPartiallyPaidInvoice(invoice?: {
  status?: unknown;
  amountPaid?: unknown;
  wasFinanced?: boolean | null;
  creditNotes?: Array<{ status?: unknown }> | null;
} | null): boolean {
  const status = String(invoice?.status || '').toUpperCase();
  if (status === 'PARTIAL') return true;
  if (status !== 'OVERDUE' || invoice?.wasFinanced || Number(invoice?.amountPaid || 0) <= 0.01) return false;
  return !invoice?.creditNotes?.some((credit) => ['ACTIVE', 'ISSUED', 'PARTIAL', 'APPLIED'].includes(String(credit.status).toUpperCase()));
}
