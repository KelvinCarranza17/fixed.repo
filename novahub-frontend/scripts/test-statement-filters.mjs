// Prueba: filtro múltiple de origen/destino y saldos a favor del estado de cuenta de todos.
import assert from 'node:assert/strict';
import { buildCustomerLedger, filterLedgerRoute, matchesRoute, routeFilterLabel } from '../src/app/utils/customerLedger.ts';
import { overdueByCurrency, overdueRows, reportColors, sumOverdue } from '../src/app/utils/overdueReport.ts';
import { advanceDetail, favorByName, missingFavor } from '../src/app/utils/statementFavor.ts';

const routes = (origin, destination) => [{ origin, destination }];
const filter = (origins = [], destinations = []) => ({ origins, destinations });

assert.ok(matchesRoute(undefined, filter()), 'sin filtro pasa todo');
assert.ok(matchesRoute(routes('Corinto', 'León'), filter(['managua', 'CORINTO'])), 'cualquiera de los orígenes marcados');
assert.ok(matchesRoute(routes(' Corinto ', 'León'), filter(['Corinto'], ['Masaya', 'León'])));
assert.ok(!matchesRoute(routes('Corinto', 'León'), filter(['Corinto'], ['Masaya'])), 'origen y destino deben cumplirse a la vez');
assert.ok(!matchesRoute([...routes('Corinto', 'León'), ...routes('Managua', 'Masaya')], filter(['Corinto'], ['Masaya'])), 'en el mismo viaje');
assert.ok(!matchesRoute([], filter(['Corinto'])));

const invoice = (id, total, origin, destination, currency = 'NIO') => ({ id, number: id, date: '2026-12-01', status: 'PENDING', total, balance: total, currency, routes: routes(origin, destination) });
const ledger = buildCustomerLedger([invoice('F1', 100, 'Corinto', 'León'), invoice('F2', 200, 'Managua', 'Masaya'), invoice('F3', 400, 'Rivas', 'León'), invoice('F4', 50, 'Managua', 'León', 'USD')], []);
const totals = (groups) => groups.map((group) => [group.currency, group.charged, group.balance]);
assert.deepEqual(totals(filterLedgerRoute(ledger, filter(['Corinto', 'Managua']))), [['NIO', 300, 300], ['USD', 50, 50]]);
assert.deepEqual(totals(filterLedgerRoute(ledger, filter(['Corinto', 'Rivas'], ['León']))), [['NIO', 500, 500]]);
assert.equal(routeFilterLabel(filter(['Corinto', 'Rivas'], ['León'])), 'Origen: Corinto, Rivas · Destino: León');
assert.equal(routeFilterLabel(filter()), '');

const favor = favorByName([
  { name: 'Ana', balanceFavorOriginalCurrencyBreakdown: [{ currency: 'NIO', amount: 100 }, { currency: 'USD', amount: 20 }] },
  { name: 'ANA', balanceFavorOriginalCurrencyBreakdown: [{ currency: 'NIO', amount: 50.5 }] },
  { name: 'Sin favor', balanceFavorOriginalCurrencyBreakdown: [] },
], (name) => name.toUpperCase());
assert.deepEqual([...favor.keys()], ['ANA']);
assert.deepEqual([...favor.get('ANA').amounts], [['NIO', 150.5], ['USD', 20]], 'se suma por moneda, sin mezclar');
// Los anticipos ya listados (en negativo) no se restan otra vez.
const rows = [{ kind: 'invoice', currency: 'NIO', balance: 900 }, { kind: 'advance', currency: 'NIO', balance: -100 }, { kind: 'advance', currency: 'USD', balance: -20 }];
assert.deepEqual(missingFavor(rows, favor.get('ANA').amounts), [{ currency: 'NIO', amount: 50.5 }]);
assert.deepEqual(missingFavor(rows, undefined), []);

// El anticipo dice de qué pago recibido sale y por qué.
const money = (value) => `C$ ${value}`;
assert.equal(
  advanceDetail({ method: 'TRANSFER', bankAccount: { bankName: 'Lafise' }, reference: '99', notes: 'Pago a varias facturas\nRecibo 7 · Anticipo', amount: 100, advanceAppliedAmount: 40 }, money),
  'Pago recibido como anticipo · Transferencia · Lafise · ref. 99 · Motivo: Pago a varias facturas · Recibo 7 · Anticipo · Recibido C$ 100, aplicado C$ 40',
);
assert.match(advanceDetail({ account: { name: 'BAC Cordobas' }, amount: 5 }, money), /^Pago recibido como anticipo · BAC · Motivo: sin anotar$/);

// Cartera vencida: lo que vence hoy se muestra y no suma.
const due = (number, day, late, balance, currency = 'NIO', kind = 'invoice') => ({ kind, number, due: day, late, total: balance, paid: 0, balance, currency });
const overdue = overdueRows([due('F2', '2026-12-29', 0, 40), due('F1', '2026-12-27', 2, 100), due('F3', '2026-12-30', 0, 7), due('A1', '2026-12-01', 0, -5, 'NIO', 'advance'), due('F4', '2026-12-28', 1, 9, 'USD')], '2026-12-29');
assert.equal(sumOverdue(overdue.filter((row) => row.currency === 'NIO'), 'balance'), 100);
const groups = overdueByCurrency([{ name: 'Zeta', rows: overdue }]);
assert.deepEqual(groups.map((group) => [group.currency, group.documents, group.dueToday, group.balance]), [['NIO', 2, 1, 100], ['USD', 1, 0, 9]]);
assert.deepEqual(groups[0].clients[0].rows.map((row) => row.number), ['F1', 'F2'], 'primero la de más mora');

// Encabezados con el color del tema.
assert.deepEqual(reportColors('#01422c'), { fill: [1, 66, 44], text: [255, 255, 255], argb: 'FF01422C', textArgb: 'FFFFFFFF' });
assert.deepEqual(reportColors('#fc0').text, [30, 41, 59], 'sobre un color claro el texto va oscuro');
assert.equal(reportColors('oklch(1 0 0)').argb, 'FF01422C');

console.log('Filtros del estado de cuenta: OK');
