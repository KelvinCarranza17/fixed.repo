import { api } from './api';

export type OpeningBalanceData = {
  currency: string;
  amount: number;
  appliedAmount: number;
  pendingAmount: number;
  overdueAmount: number | null;
  disbursedAmount: number | null;
  creditTotal: number | null;
  dueDate: string | null;
};

export type OpeningBalanceCorrection = {
  amount: number;
  overdueAmount: number | null;
  disbursedAmount: number | null;
  creditTotal: number | null;
  dueDate: string | null;
  reason: string;
};

const path = (customerId: string) => `/force-sales/portfolios/customers/${encodeURIComponent(customerId)}/opening-balance`;

export const openingBalanceCorrectionService = {
  get: (customerId: string) => api.get<OpeningBalanceData>(path(customerId)),
  save: (customerId: string, data: OpeningBalanceCorrection) => api.patch<OpeningBalanceData>(path(customerId), data),
};
