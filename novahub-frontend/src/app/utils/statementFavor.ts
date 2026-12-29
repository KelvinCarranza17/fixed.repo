/**
 * Saldos a favor en «Estados de cuenta de todos». La cifra es la misma que muestra la lista de clientes
 * (anticipos sin aplicar, notas de crédito con sobrante y saldo inicial a favor), por moneda y sin convertir.
 */
import { paymentMethodLabel } from './paymentMethods';

export type FavorCustomer = { name: string; balanceFavorOriginalCurrencyBreakdown?: Array<{ currency: string; amount: number }> };
export type FavorRow = { kind?: 'invoice' | 'advance' | 'favor'; currency: string; balance: number };

const round = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

/** Varias fichas con el mismo nombre son un solo estado de cuenta: sus saldos a favor se suman por moneda. */
export function favorByName(customers: FavorCustomer[], normalize: (name: string) => string) {
  const result = new Map<string, { name: string; amounts: Map<string, number> }>();
  for (const customer of customers) {
    for (const { currency, amount } of customer.balanceFavorOriginalCurrencyBreakdown || []) {
      if (!(Number(amount) > 0.005)) continue;
      const key = normalize(customer.name);
      const item = result.get(key) || { name: customer.name, amounts: new Map<string, number>() };
      const code = currency || 'NIO';
      item.amounts.set(code, round((item.amounts.get(code) || 0) + Number(amount)));
      result.set(key, item);
    }
  }
  return result;
}

/**
 * Lo que falta por mostrar de cada moneda: el saldo a favor total menos los anticipos que el reporte ya lista
 * (sin la casilla también salen), para no restarlos dos veces.
 */
export function missingFavor(rows: FavorRow[], amounts: Map<string, number> = new Map()) {
  return [...amounts.entries()]
    .map(([currency, total]) => ({
      currency,
      amount: round(total + rows.filter((row) => row.kind === 'advance' && row.currency === currency).reduce((acc, row) => acc + row.balance, 0)),
    }))
    .filter((item) => item.amount > 0.005);
}

type AdvancePayment = { method?: string | null; reference?: string | null; notes?: string | null; amount?: number | string; advanceAppliedAmount?: number | string | null; account?: { name?: string } | null; bankAccount?: { bankName?: string } | null };

/** De qué pago recibido sale un anticipo: método, banco, referencia, motivo anotado y cuánto se ha usado. */
export function advanceDetail(payment: AdvancePayment, money: (value: number) => string) {
  const method = paymentMethodLabel(payment.method);
  const bank = String(payment.bankAccount?.bankName || payment.account?.name || '').replace(/\s+(c[oó]rdobas|d[oó]lares)\s*$/i, '').trim();
  const reason = String(payment.notes || '').split(/\r?\n/).map((line) => line.trim()).filter(Boolean).join(' · ');
  const applied = Number(payment.advanceAppliedAmount || 0);
  return [
    'Pago recibido como anticipo',
    method !== '—' && method,
    bank,
    payment.reference && `ref. ${payment.reference}`,
    `Motivo: ${reason || 'sin anotar'}`,
    applied > 0.005 && `Recibido ${money(Number(payment.amount))}, aplicado ${money(applied)}`,
  ].filter(Boolean).join(' · ');
}
