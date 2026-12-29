/**
 * Cartera vencida: facturas y notas de débito con saldo que vencen hoy o antes.
 * Las que vencen hoy (0 días de atraso) se muestran, pero todavía no están vencidas y no suman.
 */
export type OverdueRow = { kind?: string; due: string; late: number; total: number; paid: number; balance: number };

export const overdueRows = <T extends OverdueRow>(rows: T[], today: string): T[] => rows.filter((row) => row.kind === 'invoice' && row.due <= today);

export const sumOverdue = (rows: OverdueRow[], key: 'total' | 'paid' | 'balance') => Math.round(rows.reduce((acc, row) => acc + (row.late > 0 ? row[key] : 0), 0) * 100) / 100;

export type OverdueLine<T extends OverdueRow = OverdueRow> = { client: string; row: T };

/** Una sola tabla por moneda, como la lista de cobro: por cliente y, dentro, de más a menos días de mora. */
export function overdueByCurrency<T extends OverdueRow & { currency: string; number: string }>(customers: Array<{ name: string; rows: T[] }>) {
  const sorted = [...customers].sort((a, b) => a.name.localeCompare(b.name, 'es'));
  const currencies = [...new Set(sorted.flatMap((customer) => customer.rows.map((row) => row.currency)))].sort();
  return currencies.map((currency) => {
    const clients = sorted
      .map((customer) => ({ client: customer.name, rows: customer.rows.filter((row) => row.currency === currency).sort((a, b) => b.late - a.late || a.number.localeCompare(b.number, 'es', { numeric: true })) }))
      .filter((customer) => customer.rows.length);
    const rows = clients.flatMap((customer) => customer.rows);
    return { currency, clients, documents: rows.length, dueToday: rows.filter((row) => row.late <= 0).length, balance: sumOverdue(rows, 'balance') };
  });
}
