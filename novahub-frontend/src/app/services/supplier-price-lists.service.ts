import { api } from './api';

export interface PurchaseGeneralSettings {
  supplierPriceListsEnabled: boolean;
  supplierPriceManualEdit: boolean;
  costPerPurchaseEnabled: boolean;
  costAssignmentMode: 'ORDER_THEN_FIFO' | 'FIFO';
  payOnlyLinkedInvoices: boolean;
  priceReminderEnabled: boolean;
  priceReminderFrequency: PriceReminderFrequency;
  priceReminderIntervalDays: number;
  priceReminderTime: string;
  priceReminderStartDate: string | null;
  deferPaymentAccounting: boolean;
  deferPurchaseAccounting: boolean;
}

export type PriceReminderFrequency = 'DAILY' | 'WEEKLY' | 'BIWEEKLY' | 'MONTHLY' | 'CUSTOM';

export interface PriceReminderStatus { due: boolean; occurrence: string | null }

export interface SupplierRef { id: string; code: string; name: string; isPrimary?: boolean }

export interface SupplierPriceList {
  id: string;
  name: string;
  description?: string | null;
  isActive: boolean;
  itemCount: number;
  suppliers: SupplierRef[];
}

export interface SupplierPriceItem {
  id: string;
  productId: string;
  variantId: string | null;
  code: string;
  name: string;
  price: number;
  currency: string;
  exchangeRate: number;
  updatedAt: string;
}

export interface SupplierListForOrder {
  id: string;
  name: string;
  isPrimary: boolean;
  items: Array<{ productId: string; variantId: string | null; price: number; currency: string; exchangeRate: number }>;
}

export interface ProductOption { productId: string; variantId: string | null; code: string; name: string }

export interface SupplierMatrixProduct extends ProductOption { category: string | null }

export interface SupplierMatrixItem {
  id: string;
  priceListId: string;
  productId: string;
  variantId: string | null;
  price: number;
  currency: string;
}

export interface SupplierPriceMatrix {
  lists: SupplierPriceList[];
  products: SupplierMatrixProduct[];
  items: SupplierMatrixItem[];
}

const BASE = '/purchases/supplier-price-lists';

export const supplierPriceListsService = {
  reminder: () => api.get<PriceReminderStatus>(`${BASE}/reminder`),
  acknowledgeReminder: () => api.post<PriceReminderStatus>(`${BASE}/reminder/acknowledge`, {}),
  matrix: () => api.get<SupplierPriceMatrix>(`${BASE}/matrix`),
  getSettings: () => api.get<PurchaseGeneralSettings>('/purchases/general-settings'),
  saveSettings: (body: Partial<PurchaseGeneralSettings>) => api.put<PurchaseGeneralSettings>('/purchases/general-settings', body),
  list: () => api.get<SupplierPriceList[]>(BASE),
  forSupplier: (supplierId: string) => api.get<SupplierListForOrder[]>(`${BASE}/for-supplier/${supplierId}`),
  supplierOptions: () => api.get<SupplierRef[]>(`${BASE}/supplier-options`),
  productOptions: (search: string) => api.get<ProductOption[]>(`${BASE}/product-options?search=${encodeURIComponent(search)}`),
  items: (id: string) => api.get<SupplierPriceItem[]>(`${BASE}/${id}/items`),
  create: (body: { name: string; description?: string }) => api.post<{ id: string }>(BASE, body),
  update: (id: string, body: { name: string; description?: string; isActive?: boolean }) => api.patch(`${BASE}/${id}`, body),
  setSuppliers: (id: string, suppliers: Array<{ supplierId: string; isPrimary?: boolean }>) => api.put(`${BASE}/${id}/suppliers`, { suppliers }),
  saveItem: (id: string, body: { productId: string; variantId?: string | null; price: number; currency: string }) => api.put(`${BASE}/${id}/items`, body),
  removeItem: (id: string, itemId: string) => api.delete(`${BASE}/${id}/items/${itemId}`),
  importItems: (id: string, rows: Array<{ code: string; price: number; currency?: string }>) =>
    api.post<{ saved: number; unknown: string[] }>(`${BASE}/${id}/import`, { rows }),
};
