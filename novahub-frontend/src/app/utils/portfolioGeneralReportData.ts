/** Informe general de cobros: ingresos, egresos y diferencias por gestor de cartera. */

export type ReportPayment = {
  id: string;
  customerId?: string | null;
  customer?: { id?: string } | null;
  method?: string | null;
  currency?: string | null;
  amount: number | string;
  baseAmount?: number | string | null;
  exchangeRate?: number | string | null;
  isActive?: boolean;
};

export type ReportPortfolio = {
  name: string;
  status?: string;
  assignedTo?: { name: string } | null;
  customers: Array<{ assignmentStatus?: string; customer: { id: string } }>;
};

export type GeneralReportRow = { manager: string; recovered: number; difference: number };

export type GeneralReport = {
  receipts: number;
  cashLocal: number;
  cashDollar: number;
  deposits: number;
  disbursements: number;
  otherExpenses: number;
  total: number;
  difference: number;
  managers: GeneralReportRow[];
};

const round = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;
/** Saldo a favor y retenciones no son dinero recibido. */
const NOT_MONEY = ['CUSTOMER_BALANCE', 'WITHHOLDING'];
const UNASSIGNED = 'Sin cartera asignada';

export function buildPortfolioGeneralReport(
  payments: ReportPayment[],
  portfolios: ReportPortfolio[],
  options: { baseCurrency: string; includeUnassigned: boolean },
): GeneralReport {
  const managerOf = new Map<string, string>();
  const recovered = new Map<string, number>();
  portfolios.filter((portfolio) => portfolio.status !== 'CLOSED').forEach((portfolio) => {
    const manager = portfolio.assignedTo?.name || portfolio.name;
    recovered.set(manager, recovered.get(manager) || 0);
    portfolio.customers
      .filter((row) => !row.assignmentStatus || row.assignmentStatus === 'ACTIVE')
      .forEach((row) => managerOf.set(row.customer.id, manager));
  });

  let cashLocal = 0;
  let cashDollar = 0;
  let cashDollarInBase = 0;
  let deposits = 0;

  payments.forEach((payment) => {
    const method = String(payment.method || '').toUpperCase();
    const amount = Number(payment.amount || 0);
    if (payment.isActive === false || !amount || NOT_MONEY.includes(method)) return;
    const manager = managerOf.get(String(payment.customerId || payment.customer?.id || ''))
      || (options.includeUnassigned ? UNASSIGNED : '');
    if (!manager) return;

    const currency = String(payment.currency || options.baseCurrency).toUpperCase();
    const inBase = currency === options.baseCurrency
      ? amount
      : Number(payment.baseAmount ?? amount * Number(payment.exchangeRate || 1));

    if (method !== 'CASH') deposits += inBase;
    else if (currency === 'USD' && options.baseCurrency !== 'USD') { cashDollar += amount; cashDollarInBase += inBase; }
    else cashLocal += inBase;

    recovered.set(manager, (recovered.get(manager) || 0) + inBase);
  });

  const managers = [...recovered.entries()]
    .sort(([a], [b]) => Number(a === UNASSIGNED) - Number(b === UNASSIGNED) || a.localeCompare(b, 'es', { numeric: true }))
    .map(([manager, value]) => ({ manager, recovered: round(value), difference: 0 }));
  const receipts = round(managers.reduce((sum, row) => sum + row.recovered, 0));
  // Los egresos todavía no se registran en Carteras: se muestran en cero para conservar el formato.
  const disbursements = 0;
  const otherExpenses = 0;

  return {
    receipts,
    cashLocal: round(cashLocal),
    cashDollar: round(cashDollar),
    deposits: round(deposits),
    disbursements,
    otherExpenses,
    total: round(cashLocal + cashDollarInBase - disbursements - otherExpenses),
    difference: round(receipts - cashLocal - cashDollarInBase - deposits),
    managers,
  };
}
