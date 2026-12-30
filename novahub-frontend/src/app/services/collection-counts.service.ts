import { api } from './api';
import type { CollectionCount } from '../utils/collectionCount';

/** Arqueos de cobranza. El número y el nombre del gestor los asigna el servidor. */
export const collectionCountsService = {
  list: () => api.get<CollectionCount[]>('/force-sales/collection-counts'),
  save: ({ portfolioId, date, status, exchangeRate, receipts, cashLocal, cashDollar, deposits, disbursements, otherExpenses }: CollectionCount) =>
    api.put<CollectionCount>('/force-sales/collection-counts', { portfolioId, date, status, exchangeRate, receipts, cashLocal, cashDollar, deposits, disbursements, otherExpenses }),
};
