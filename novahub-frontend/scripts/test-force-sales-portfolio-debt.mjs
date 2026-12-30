import test from 'node:test';
import assert from 'node:assert/strict';
import { resolvePortfolioDebt } from '../src/app/utils/forceSalesPortfolioDebt.ts';

const credit = (values) => resolvePortfolioDebt({ total: 8040, overdue: 824, current: 4040, dueDate: '2027-01-29', signedBalance: '5000', ...values });

test('con saldo inicial positivo, la deuda es Corriente e incluye la mora', () => {
  assert.deepEqual(credit({}), { signedBalance: '-4040', dueDate: '2027-01-29', error: '', overdueAmount: 824, currentAmount: 3216, disbursedAmount: 5000, creditTotal: 8040 });
});

test('un crédito pagado no queda como saldo a favor', () => {
  assert.deepEqual(credit({ overdue: '', current: 0 }), { signedBalance: '', dueDate: '', error: '' });
});

test('rechaza mora mayor que la deuda y deuda mayor que el crédito', () => {
  assert.match(credit({ overdue: 5000 }).error, /mora/);
  assert.match(credit({ current: 9000 }).error, /Corriente/);
});

test('rechaza un desembolso mayor que el total del crédito', () => {
  assert.match(credit({ signedBalance: '230000' }).error, /desembolso/);
});

test('sin saldo inicial se mantiene la regla anterior', () => {
  const result = resolvePortfolioDebt({ total: 500, overdue: 200, current: 300, dueDate: '', signedBalance: '' });
  assert.equal(result.signedBalance, '-500');
  assert.equal(result.creditTotal, undefined);
});
