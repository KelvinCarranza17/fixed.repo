import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyPendingListPrices } from './supplierPriceList.ts';

const price = { productId: 'p1', variantId: null, currency: 'NIO', exchangeRate: 1 };
const lists = [
  { id: 'managua', name: 'Managua', isPrimary: true, items: [{ ...price, price: 150 }] },
  { id: 'corinto', name: 'Corinto', isPrimary: false, items: [{ ...price, price: 152 }] },
];
const target = { currency: 'NIO', exchangeRate: 1 };

test('toma la lista principal y recalcula el total', () => {
  const [line] = applyPendingListPrices([{ productId: 'p1', quantity: 10, listPending: true }], lists, target) as any[];
  assert.equal(line.supplierPriceListId, 'managua');
  assert.equal(line.unitPrice, 150);
  assert.equal(line.total, 1500);
});

test('respeta la lista que la línea ya tenía', () => {
  const [line] = applyPendingListPrices([{ productId: 'p1', quantity: 1, listPending: true, supplierPriceListId: 'corinto' }], lists, target) as any[];
  assert.equal(line.unitPrice, 152);
});

test('no toca las líneas guardadas ni inventa precio para un producto sin lista', () => {
  const saved = { productId: 'p1', quantity: 1, unitPrice: 99 };
  const [kept, unlisted] = applyPendingListPrices([saved, { productId: 'p2', quantity: 1, unitPrice: 5, listPending: true }], lists, target) as any[];
  assert.equal(kept, saved);
  assert.equal(unlisted.unitPrice, 5);
  assert.equal(unlisted.supplierPriceListId, null);
});
