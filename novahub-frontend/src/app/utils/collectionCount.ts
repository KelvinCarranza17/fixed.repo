/** Arqueo de cobranza por gestor. No tiene relación con el arqueo de caja. */

export type CollectionReceipt = { id: string; number: string; customerName: string; amount: number; currency: string; method: string };
export type CollectionEntry = { id: string; description: string; amount: number };

export type CollectionCount = {
  id: string;
  code: number;
  date: string;
  portfolioId: string;
  manager: string;
  status: 'PENDING' | 'FINISHED';
  exchangeRate: number;
  receipts: CollectionReceipt[];
  /** Cantidad contada por denominación, en córdobas y en dólares. */
  cashLocal: Record<string, number>;
  cashDollar: Record<string, number>;
  deposits: CollectionEntry[];
  disbursements: CollectionEntry[];
  otherExpenses: CollectionEntry[];
};

export type CollectionTotals = {
  receipts: number;
  cashLocal: number;
  cashDollar: number;
  deposits: number;
  disbursements: number;
  otherExpenses: number;
  cash: number;
  difference: number;
};

const round = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;
const sum = (values: number[]) => round(values.reduce((total, value) => total + (Number(value) || 0), 0));
const counted = (quantities: Record<string, number>) => sum(Object.entries(quantities).map(([value, quantity]) => Number(value) * quantity));

export function collectionCountTotals(count: CollectionCount): CollectionTotals {
  const receipts = sum(count.receipts.map((receipt) => receipt.currency === 'USD' ? receipt.amount * count.exchangeRate : receipt.amount));
  const cashLocal = counted(count.cashLocal);
  const cashDollar = counted(count.cashDollar);
  const deposits = sum(count.deposits.map((entry) => entry.amount));
  const disbursements = sum(count.disbursements.map((entry) => entry.amount));
  const otherExpenses = sum(count.otherExpenses.map((entry) => entry.amount));
  const cash = round(cashLocal + cashDollar * count.exchangeRate);
  // Lo entregado (efectivo, depósitos y lo que salió de la ruta) contra lo cobrado en recibos.
  const difference = round(cash + deposits + disbursements + otherExpenses - receipts);
  return { receipts, cashLocal, cashDollar, deposits, disbursements, otherExpenses, cash, difference };
}

export function addCollectionTotals(list: CollectionTotals[]): CollectionTotals {
  const key = (name: keyof CollectionTotals) => sum(list.map((item) => item[name]));
  return {
    receipts: key('receipts'), cashLocal: key('cashLocal'), cashDollar: key('cashDollar'), deposits: key('deposits'),
    disbursements: key('disbursements'), otherExpenses: key('otherExpenses'), cash: key('cash'), difference: key('difference'),
  };
}
