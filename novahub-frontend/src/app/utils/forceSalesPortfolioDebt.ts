export type PortfolioDebtInput = {
  total: unknown;
  overdue: unknown;
  current: unknown;
  dueDate: string;
  signedBalance: string;
};

const blank = (value: unknown) => String(value ?? '').trim() === '';
const round = (value: number) => Math.round(value * 100) / 100;

/**
 * "Total a pagar" es la deuda del cliente, escrita en positivo, y se reparte en mora y corriente.
 * Devuelve el saldo con la convención de la carga (negativo = debe).
 */
export function resolvePortfolioDebt({ total, overdue, current, dueDate, signedBalance }: PortfolioDebtInput) {
  const result: { signedBalance: string; dueDate: string; overdueAmount?: number; currentAmount?: number; error: string } = {
    signedBalance, dueDate, error: '',
  };
  const fail = (error: string) => ({ ...result, error });
  if (dueDate) {
    const parsed = new Date(`${dueDate}T12:00:00Z`);
    if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== dueDate) return fail('La fecha de vencimiento no es válida.');
  }
  if ([total, overdue, current].every(blank)) {
    return dueDate && !(Number(signedBalance) < 0) ? fail('La fecha de vencimiento requiere un total a pagar.') : result;
  }
  if ([total, overdue, current].some((value) => !blank(value) && !(Number.isFinite(Number(value)) && Number(value) >= 0))) {
    return fail('Total a pagar, mora y corriente deben ser montos positivos.');
  }

  const hasAging = !blank(overdue) || !blank(current);
  const debt = round(blank(total) ? Number(overdue || 0) + Number(current || 0) : Number(total));
  if (hasAging) {
    result.overdueAmount = round(blank(overdue) ? debt - Number(current) : Number(overdue));
    result.currentAmount = round(blank(current) ? debt - Number(overdue) : Number(current));
    if (result.overdueAmount < 0 || result.currentAmount < 0 || Math.abs(result.overdueAmount + result.currentAmount - debt) > 0.01) {
      return fail('Mora más corriente debe ser igual al total a pagar.');
    }
  }
  if (debt > 0) {
    if (!blank(signedBalance) && Number(signedBalance) !== 0 && Math.abs(Number(signedBalance) + debt) > 0.01) {
      return fail('El saldo inicial no coincide con el total a pagar; deja el saldo inicial vacío.');
    }
    result.signedBalance = String(-debt);
  } else if (dueDate || Number(signedBalance) < 0) {
    return fail('El total a pagar es 0 y no admite vencimiento ni saldo pendiente.');
  }
  return result;
}
