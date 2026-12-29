/**
 * Voucher de cobro en papel térmico para los abonos registrados desde Cartera o desde la visita de ruta.
 * Solo aplica a las empresas listadas; el resto conserva el comprobante de pago normal.
 */
const COLLECTION_VOUCHER_TENANTS = new Set([
  'f47ea5c9-ef10-4725-a87d-b2e617f165af', // Invercredith
]);

export const usesCollectionVoucher = (clientTenantId?: string | null) =>
  Boolean(clientTenantId && COLLECTION_VOUCHER_TENANTS.has(clientTenantId));

export type CollectionVoucher = {
  companyName: string;
  companyPhone?: string | null;
  number?: string | null;
  customerName: string;
  paidAt: Date;
  disbursedAt?: string | null;
  dueDate?: string | null;
  disbursedAmount?: string | null;
  totalDue: string;
  previousBalance: string;
  payment: string;
  currentBalance: string;
  overdue?: string | null;
  collectorName?: string | null;
  routeName?: string | null;
};

export type VoucherLine = { text: string; bold?: boolean; center?: boolean; underline?: boolean };

export const VOUCHER_WIDTH = 32;

const civilDate = (value?: string | null) => value ? value.slice(0, 10).split('-').reverse().join('-') : '';

function wrap(value: string): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of value.trim().split(/\s+/).filter(Boolean)) {
    for (const chunk of word.match(new RegExp(`.{1,${VOUCHER_WIDTH}}`, 'g')) || []) {
      if (!line) line = chunk;
      else if (`${line} ${chunk}`.length <= VOUCHER_WIDTH) line += ` ${chunk}`;
      else { lines.push(line); line = chunk; }
    }
  }
  if (line) lines.push(line);
  return lines;
}

/** «ETIQUETA:      valor», con el valor a la derecha; si no caben juntos pasa a la línea siguiente. */
function pair(label: string, value?: string | null): VoucherLine[] {
  const text = String(value || '');
  if (!text) return [{ text: label }];
  const gap = VOUCHER_WIDTH - label.length - text.length;
  return gap > 0 ? [{ text: label + ' '.repeat(gap) + text }] : [{ text: label }, { text: text.padStart(VOUCHER_WIDTH) }];
}

export function buildCollectionVoucherLines(voucher: CollectionVoucher): VoucherLine[] {
  const centered = (value: string, extra: Partial<VoucherLine> = {}): VoucherLine[] =>
    wrap(value).map((text) => ({ text, center: true, ...extra }));
  const blank: VoucherLine = { text: '' };
  const solid = { text: '='.repeat(VOUCHER_WIDTH) };
  const dashed = { text: '-'.repeat(VOUCHER_WIDTH) };
  const day = [voucher.paidAt.getDate(), voucher.paidAt.getMonth() + 1].map((part) => String(part).padStart(2, '0')).join('-');
  const hour = voucher.paidAt.getHours();
  const time = `${hour % 12 || 12}:${String(voucher.paidAt.getMinutes()).padStart(2, '0')} ${hour < 12 ? 'a. m.' : 'p. m.'}`;

  return [
    ...centered(voucher.companyName.toUpperCase(), { bold: true }),
    ...centered(`CEL: ${voucher.companyPhone || ''}`),
    blank,
    ...centered(`RECIBO No. ${voucher.number || ''}`, { bold: true, underline: true }),
    blank,
    ...centered(voucher.customerName.toUpperCase()),
    ...centered(`${day}-${voucher.paidAt.getFullYear()} A LAS ${time}`),
    blank,
    solid,
    ...centered('DETALLE DEL CREDITO'),
    dashed,
    ...pair('FECHA DESEMBOLSO:', civilDate(voucher.disbursedAt)),
    ...pair('FECHA VENCIMIENTO:', civilDate(voucher.dueDate)),
    ...pair('MONTO DESEMBOLSADO:', voucher.disbursedAmount),
    ...pair('TOTAL A PAGAR:', voucher.totalDue),
    dashed,
    ...pair('SALDO ANTERIOR:', voucher.previousBalance),
    ...pair('ABONO:', voucher.payment),
    dashed,
    ...pair('SALDO ACTUAL:', voucher.currentBalance),
    ...pair('MORA CORRIENTE:', voucher.overdue),
    solid,
    blank,
    blank,
    dashed,
    ...pair('GESTOR DE COBRO', voucher.collectorName),
    ...pair('RUTA:', voucher.routeName),
    { text: 'SOPORTE TÉCNICO' },
    blank,
    ...centered('EXIJA SU RECIBO!', { bold: true }),
  ];
}
