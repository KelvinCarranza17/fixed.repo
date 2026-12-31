import { useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, CircleDollarSign, Download, ListChecks, Package, Plus, Upload } from 'lucide-react';
import { toast } from 'sonner';
import * as XLSX from 'xlsx';
import { useAuth } from '../../contexts/AuthContext';
import { useCurrency } from '../../contexts/CurrencyContext';
import { getApiErrorMessage } from '../../services/api';
import { supplierPriceListsService, type SupplierMatrixProduct, type SupplierPriceList } from '../../services/supplier-price-lists.service';
import { buildDownloadFileName } from '../../utils/exportFileNames';
import { PriceListRowsTable } from '../ventas/PriceListRowsTable';
import { SalesKpiCard } from '../ventas/SalesKpiCard';
import { Button } from '../ui/button';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { SupplierPriceListDialog } from './SupplierPriceListDialog';

const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const rowKey = (row: { productId: string; variantId: string | null }) => `${row.productId}|${row.variantId || ''}`;
const cellKey = (listId: string, row: { productId: string; variantId: string | null }) => `${listId}|${rowKey(row)}`;
/** Lee «12.5», «1,250.00», «$ 12.5», «USD 12.5» o «C$ 450»; sin moneda escrita usa la del topbar. */
function parsePrice(raw: unknown, fallback: string): { price: number; currency: string } | null {
  const match = String(raw ?? '').trim().toUpperCase().match(/^(USD|NIO|C\$|\$)?\s*(\d[\d,]*(?:\.\d+)?|\.\d+)$/);
  if (!match) return null;
  const currency = !match[1] ? fallback : match[1] === 'USD' || match[1] === '$' ? 'USD' : 'NIO';
  const text = /^\d+,\d{1,2}$/.test(match[2]) ? match[2].replace(',', '.') : match[2].replace(/,/g, '');
  const price = Number(text);
  return Number.isFinite(price) && price >= 0 ? { price, currency } : null;
}

type PendingImport = { listId: string; rows: Array<{ code: string; price: number; currency: string }> };

export function SupplierPriceListsView() {
  const { user, canPerform } = useAuth();
  const queryClient = useQueryClient();
  const { displayCurrency, baseCurrency } = useCurrency();
  const canCreate = canPerform('PURCHASES_PRICE_LISTS', 'create');
  const canEdit = canPerform('PURCHASES_PRICE_LISTS', 'edit');
  const canImport = canPerform('PURCHASES_PRICE_LISTS', 'import');

  const [dialog, setDialog] = useState<{ list?: SupplierPriceList } | null>(null);
  const [onlyMissing, setOnlyMissing] = useState(false);
  const [pending, setPending] = useState<PendingImport[] | null>(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const query = useQuery({
    queryKey: ['purchases', 'supplier-price-lists', user?.tenantId, 'matrix'],
    queryFn: () => supplierPriceListsService.matrix(),
    enabled: Boolean(user?.tenantId),
  });
  const lists = query.data?.lists || [];
  const products = query.data?.products || [];
  const prices = new Map((query.data?.items || []).map((item) => [cellKey(item.priceListId, item), item]));
  // Precio nuevo: en la moneda del topbar, como en ventas.
  const currency = displayCurrency;

  const isMissing = (product: SupplierMatrixProduct) => lists.some((list) => !prices.has(cellKey(list.id, product)));
  const visibleProducts = onlyMissing ? products.filter(isMissing) : products;
  const loadedCount = products.reduce((total, product) => total + lists.filter((list) => prices.has(cellKey(list.id, product))).length, 0);
  const missingCount = lists.length ? products.filter(isMissing).length : 0;
  const kpi = (value: number) => (query.isPending || query.isError ? '—' : value);

  // La orden de compra lee estas mismas listas.
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['purchases', 'supplier-price-lists'] });

  const savePrice = async (listId: string, key: string, price: number | null) => {
    const product = products.find((entry) => rowKey(entry) === key);
    if (!product) return;
    const item = prices.get(cellKey(listId, product));
    if (price === null) {
      if (item) await supplierPriceListsService.removeItem(listId, item.id);
      return;
    }
    await supplierPriceListsService.saveItem(listId, { productId: product.productId, variantId: product.variantId, price, currency: item?.currency || currency });
  };

  const downloadTemplate = () => {
    const data = visibleProducts.map((product) => [product.code, product.name, ...lists.map((list) => {
      const item = prices.get(cellKey(list.id, product));
      if (!item) return '';
      return item.currency === currency ? item.price : `${item.currency} ${item.price}`;
    })]);
    const sheet = XLSX.utils.aoa_to_sheet([['Código', 'Producto', ...lists.map((list) => list.name)], ...data]);
    sheet['!cols'] = [{ wch: 18 }, { wch: 44 }, ...lists.map(() => ({ wch: 18 }))];
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, sheet, 'Precios');
    XLSX.writeFile(book, buildDownloadFileName(['precios_proveedor'], 'xlsx'));
  };

  const readFile = async (file: File) => {
    try {
      const book = XLSX.read(await file.arrayBuffer());
      const raw = XLSX.utils.sheet_to_json<Record<string, unknown>>(book.Sheets[book.SheetNames[0]], { defval: '' });
      const byCode = new Map(products.map((product) => [plain(product.code), product]));
      let invalid = 0;
      const result = lists.map((list) => ({
        listId: list.id,
        rows: raw.flatMap((row) => {
          const code = String(row['Código'] ?? row['Codigo'] ?? '').trim();
          if (!code || String(row[list.name] ?? '').trim() === '') return [];
          const value = parsePrice(row[list.name], currency);
          if (!value) { invalid += 1; return []; }
          // Solo se envía lo que cambia.
          const product = byCode.get(plain(code));
          const item = product ? prices.get(cellKey(list.id, product)) : undefined;
          return item && item.price === value.price && item.currency === value.currency ? [] : [{ code, ...value }];
        }),
      })).filter((entry) => entry.rows.length);
      if (invalid) toast.warning(`${invalid} casillas no tienen un precio válido y se omiten.`);
      if (!result.length) { toast.error('El archivo no trae precios nuevos. Usa la plantilla: una columna por lista, con su nombre.'); return; }
      setPending(result);
    } catch {
      toast.error('No se pudo leer el archivo.');
    }
  };

  const confirmImport = async () => {
    if (!pending) return;
    setBusy(true);
    let saved = 0;
    const unknown = new Set<string>();
    try {
      for (const entry of pending) {
        const result = await supplierPriceListsService.importItems(entry.listId, entry.rows);
        saved += result.saved;
        result.unknown.forEach((code) => unknown.add(code));
      }
      toast.success(`${saved} precios cargados.`);
      if (unknown.size) toast.warning(`Sin producto para: ${[...unknown].slice(0, 8).join(', ')}${unknown.size > 8 ? '…' : ''}`);
    } catch (error) {
      toast.error(getApiErrorMessage(error, `No se pudo completar la importación. Se cargaron ${saved} precios.`));
    } finally {
      await refresh();
      setPending(null);
      setBusy(false);
    }
  };

  return (
    <div className="min-w-0 max-w-full space-y-3">
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="min-w-0">
          <h2 className="nh-module-title">Listas de precios de proveedor</h2>
          <p className="text-sm text-muted-foreground">Precios a los que te venden. Se usan en las órdenes de compra del proveedor vinculado.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {canCreate && <Button variant="outline" className="rounded-xl" onClick={() => setDialog({})}><Plus className="mr-2 size-4" /> Nueva lista</Button>}
          <Button variant="outline" className="rounded-xl" onClick={downloadTemplate} disabled={!lists.length || !visibleProducts.length}><Download className="mr-2 size-4" /> Plantilla ({visibleProducts.length})</Button>
          {canImport && <Button className="rounded-xl" onClick={() => fileRef.current?.click()} disabled={busy || !lists.length}><Upload className="mr-2 size-4" /> Importar precios</Button>}
          <input ref={fileRef} type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ''; if (file) void readFile(file); }} />
        </div>
      </div>

      <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <SalesKpiCard title="Productos" value={kpi(products.length)} icon={Package} color="text-primary" bg="bg-primary/10" kind="indicator" />
        <SalesKpiCard title="Listas visibles" value={kpi(lists.length)} icon={ListChecks} color="text-primary" bg="bg-primary/10" kind="indicator" />
        <SalesKpiCard title="Precios cargados" value={kpi(loadedCount)} icon={CircleDollarSign} color="text-primary" bg="bg-primary/10" kind="indicator" />
        <SalesKpiCard title="Productos con precios faltantes" value={kpi(missingCount)} icon={AlertTriangle} color="text-primary" bg="bg-primary/10" kind="filter" active={onlyMissing} onClick={() => setOnlyMissing((value) => !value)} />
      </div>

      {query.isLoading && <p role="status" className="text-sm text-muted-foreground">Cargando listas…</p>}
      {query.isError && <p role="alert" className="text-sm text-destructive">{getApiErrorMessage(query.error, 'No se pudieron cargar las listas.')}</p>}
      {query.isSuccess && !lists.length && (
        <p className="rounded-2xl border border-dashed p-6 text-center text-sm text-muted-foreground">Aún no hay listas. Crea la primera con «Nueva lista».</p>
      )}

      {query.isSuccess && lists.length > 0 && (
        <PriceListRowsTable
          preferenceKey="purchases.price-lists"
          lists={lists}
          products={visibleProducts.map((product) => ({ id: rowKey(product), code: product.code, name: product.name }))}
          items={(query.data?.items || []).map((item) => ({ priceListId: item.priceListId, productId: rowKey(item), price: item.price, currency: item.currency }))}
          canEdit={canEdit}
          baseCurrency={baseCurrency}
          onSaved={refresh}
          onSavePrice={savePrice}
          onEdit={canEdit ? (list) => setDialog({ list }) : undefined}
          editTitle="Editar nombre y proveedores"
          listNote={(list) => (!list.isActive ? 'Inactiva' : list.suppliers.length ? null : 'Sin proveedor vinculado')}
        />
      )}

      {dialog && <SupplierPriceListDialog key={dialog.list?.id || 'new'} list={dialog.list} canAssign={canEdit} onClose={() => setDialog(null)} />}
      <ConfirmDialog open={pending !== null} onOpenChange={(open) => { if (!open && !busy) setPending(null); }} title="Actualizar precios" confirmLabel="Actualizar"
        description={`Se actualizarán ${(pending || []).reduce((total, entry) => total + entry.rows.length, 0)} precios en ${pending?.length || 0} listas. Las casillas vacías no cambian nada.`}
        onConfirm={confirmImport} />
    </div>
  );
}
