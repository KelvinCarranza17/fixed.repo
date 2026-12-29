import { useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Check, ChevronLeft, ChevronRight, CircleDollarSign, Download, ListChecks, Loader2, Package, Pencil, Plus, Search, Star, Upload, X } from 'lucide-react';
import { toast } from 'sonner';
import * as XLSX from 'xlsx';
import { useAuth } from '../../contexts/AuthContext';
import { getApiErrorMessage } from '../../services/api';
import { supplierPriceListsService, type SupplierMatrixItem, type SupplierMatrixProduct, type SupplierPriceList } from '../../services/supplier-price-lists.service';
import { buildDownloadFileName } from '../../utils/exportFileNames';
import { SalesKpiCard } from '../ventas/SalesKpiCard';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { Input } from '../ui/input';
import { Table } from '../ui/table';
import { SupplierPriceListDialog } from './SupplierPriceListDialog';

const PAGE_SIZE = 50;
const symbol = (currency: string) => (currency === 'USD' ? '$' : 'C$');
const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const rowKey = (row: { productId: string; variantId: string | null }) => `${row.productId}|${row.variantId || ''}`;
const cellKey = (listId: string, row: { productId: string; variantId: string | null }) => `${listId}|${rowKey(row)}`;
const money = (item: SupplierMatrixItem) => `${symbol(item.currency)} ${item.price.toLocaleString('es-NI', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`;

/** Lee «12.5», «1,250.00», «$ 12.5», «USD 12.5» o «C$ 450»; sin moneda escrita usa la elegida en la vista. */
function parsePrice(raw: unknown, fallback: string): { price: number; currency: string } | null {
  const match = String(raw ?? '').trim().toUpperCase().match(/^(USD|NIO|C\$|\$)?\s*(\d[\d,]*(?:\.\d+)?|\.\d+)$/);
  if (!match) return null;
  const currency = !match[1] ? fallback : match[1] === 'USD' || match[1] === '$' ? 'USD' : 'NIO';
  const text = /^\d+,\d{1,2}$/.test(match[2]) ? match[2].replace(',', '.') : match[2].replace(/,/g, '');
  const price = Number(text);
  return Number.isFinite(price) && price >= 0 ? { price, currency } : null;
}

type Draft = Record<string, { price: string; currency: string }>;
type PendingImport = { listId: string; rows: Array<{ code: string; price: number; currency: string }> };

export function SupplierPriceListsView() {
  const { user, canPerform } = useAuth();
  const queryClient = useQueryClient();
  const canCreate = canPerform('PURCHASES_PRICE_LISTS', 'create');
  const canEdit = canPerform('PURCHASES_PRICE_LISTS', 'edit');
  const canImport = canPerform('PURCHASES_PRICE_LISTS', 'import');

  const [dialog, setDialog] = useState<{ list?: SupplierPriceList } | null>(null);
  const [search, setSearch] = useState('');
  const [supplierId, setSupplierId] = useState('');
  const [onlyMissing, setOnlyMissing] = useState(false);
  const [page, setPage] = useState(1);
  const [currency, setCurrency] = useState('NIO');
  const [editing, setEditing] = useState<{ key: string; values: Draft } | null>(null);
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
  const suppliers = [...new Map(lists.flatMap((list) => list.suppliers).map((supplier) => [supplier.id, supplier])).values()]
    .sort((a, b) => a.name.localeCompare(b.name, 'es'));
  const columns = supplierId ? lists.filter((list) => list.suppliers.some((supplier) => supplier.id === supplierId)) : lists;

  const isMissing = (product: SupplierMatrixProduct) => columns.some((list) => !prices.has(cellKey(list.id, product)));
  const term = plain(search.trim());
  const filtered = products.filter((product) => (!term || plain(`${product.code} ${product.name} ${product.category || ''}`).includes(term))
    && (!onlyMissing || isMissing(product)));
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const rows = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  const loadedCount = products.reduce((total, product) => total + columns.filter((list) => prices.has(cellKey(list.id, product))).length, 0);
  const missingCount = columns.length ? products.filter(isMissing).length : 0;
  const kpi = (value: number) => (query.isPending || query.isError ? '—' : value);

  // La orden de compra lee estas mismas listas.
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['purchases', 'supplier-price-lists'] });

  const beginEdit = (product: SupplierMatrixProduct) => setEditing({
    key: rowKey(product),
    values: Object.fromEntries(columns.map((list) => {
      const item = prices.get(cellKey(list.id, product));
      return [list.id, { price: item ? String(item.price) : '', currency: item?.currency || currency }];
    })),
  });

  const saveRow = async (product: SupplierMatrixProduct) => {
    if (!editing || busy) return;
    const changes: Array<() => Promise<unknown>> = [];
    for (const list of columns) {
      const draft = editing.values[list.id];
      if (!draft) continue;
      const item = prices.get(cellKey(list.id, product));
      // Dejar vacía una casilla que tenía precio lo quita de la lista.
      if (!draft.price.trim()) {
        if (item) changes.push(() => supplierPriceListsService.removeItem(list.id, item.id));
        continue;
      }
      const price = Number(draft.price.trim().replace(',', '.'));
      if (!Number.isFinite(price) || price < 0) { toast.error(`Escribe un precio válido en «${list.name}».`); return; }
      if (item && item.price === price && item.currency === draft.currency) continue;
      changes.push(() => supplierPriceListsService.saveItem(list.id, { productId: product.productId, variantId: product.variantId, price, currency: draft.currency }));
    }
    if (!changes.length) { setEditing(null); return; }
    setBusy(true);
    try {
      for (const change of changes) await change();
      await refresh();
      setEditing(null);
      toast.success('Precios guardados');
    } catch (error) {
      await refresh();
      toast.error(getApiErrorMessage(error, 'No se pudieron guardar los precios.'));
    } finally {
      setBusy(false);
    }
  };

  const downloadTemplate = () => {
    const data = filtered.map((product) => [product.code, product.name, ...columns.map((list) => {
      const item = prices.get(cellKey(list.id, product));
      if (!item) return '';
      return item.currency === currency ? item.price : `${item.currency} ${item.price}`;
    })]);
    const sheet = XLSX.utils.aoa_to_sheet([['Código', 'Producto', ...columns.map((list) => list.name)], ...data]);
    sheet['!cols'] = [{ wch: 18 }, { wch: 44 }, ...columns.map(() => ({ wch: 18 }))];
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
          <Button variant="outline" className="rounded-xl" onClick={downloadTemplate} disabled={!columns.length || !filtered.length}><Download className="mr-2 size-4" /> Plantilla ({filtered.length})</Button>
          {canImport && <Button className="rounded-xl" onClick={() => fileRef.current?.click()} disabled={busy || !lists.length}><Upload className="mr-2 size-4" /> Importar precios</Button>}
          <input ref={fileRef} type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ''; if (file) void readFile(file); }} />
        </div>
      </div>

      <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <SalesKpiCard title="Productos" value={kpi(products.length)} icon={Package} color="text-primary" bg="bg-primary/10" kind="indicator" />
        <SalesKpiCard title="Listas visibles" value={kpi(columns.length)} icon={ListChecks} color="text-primary" bg="bg-primary/10" kind="indicator" />
        <SalesKpiCard title="Precios cargados" value={kpi(loadedCount)} icon={CircleDollarSign} color="text-primary" bg="bg-primary/10" kind="indicator" />
        <SalesKpiCard title="Productos con precios faltantes" value={kpi(missingCount)} icon={AlertTriangle} color="text-primary" bg="bg-primary/10" kind="filter" active={onlyMissing} onClick={() => { setOnlyMissing((value) => !value); setPage(1); }} />
      </div>

      <div className="flex min-w-0 flex-col gap-2 md:flex-row">
        <div className="relative min-w-0 md:flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input className="h-10 pl-9" placeholder="Buscar producto, código o categoría…" aria-label="Buscar producto, código o categoría" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} />
        </div>
        <select aria-label="Filtrar listas por proveedor" value={supplierId} onChange={(event) => { setSupplierId(event.target.value); setEditing(null); setPage(1); }} className="h-10 min-w-0 max-w-full border border-border bg-background px-3 text-sm md:w-64">
          <option value="">Todos los proveedores</option>
          {suppliers.map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.name}</option>)}
        </select>
        <select aria-label="Moneda para precios nuevos" value={currency} onChange={(event) => setCurrency(event.target.value)} className="h-10 border border-border bg-background px-3 text-sm">
          <option value="NIO">Precios nuevos en C$</option>
          <option value="USD">Precios nuevos en $</option>
        </select>
      </div>

      {query.isLoading && <p role="status" className="text-sm text-muted-foreground">Cargando matriz…</p>}
      {query.isError && <p role="alert" className="text-sm text-destructive">{getApiErrorMessage(query.error, 'No se pudieron cargar las listas.')}</p>}
      {query.isSuccess && !lists.length && (
        <p className="rounded-2xl border border-dashed p-6 text-center text-sm text-muted-foreground">Aún no hay listas. Crea la primera con «Nueva lista» y marca qué proveedores venden con ella.</p>
      )}

      {query.isSuccess && lists.length > 0 && (
        <>
          <div className="max-h-[70vh] min-w-0 max-w-full overflow-auto rounded-2xl border bg-card focus-visible:outline-primary" tabIndex={0} role="region" aria-label="Precios por producto y lista de proveedor">
            <Table bare responsiveCards={false} copyableCells={false} className="w-max min-w-full border-collapse text-sm text-foreground">
              <thead className="sticky top-0 z-20 bg-muted">
                <tr>
                  <th className="sticky left-0 z-10 w-44 min-w-44 border-b border-r bg-muted px-3 py-2 text-left font-bold sm:w-80 sm:min-w-80">Producto</th>
                  {columns.map((list) => (
                    <th key={list.id} className="w-48 min-w-48 border-b border-r px-3 py-2 text-right align-top font-bold">
                      <span className="flex items-center justify-end gap-1">
                        <span className="min-w-0 break-words">{list.name}</span>
                        {canEdit && <Button type="button" variant="ghost" size="icon" className="size-7 shrink-0" aria-label={`Editar ${list.name}`} title="Editar nombre y proveedores" onClick={() => setDialog({ list })}><Pencil className="size-3.5" /></Button>}
                      </span>
                      <span className="block max-w-56 truncate text-xs font-normal text-muted-foreground" title={list.suppliers.map((supplier) => supplier.name).join(', ')}>
                        {list.suppliers.length
                          ? <>{list.suppliers.some((supplier) => supplier.isPrimary) && <Star className="mr-1 inline size-3 fill-current" aria-label="Lista principal" />}{list.suppliers.map((supplier) => supplier.name).join(', ')}</>
                          : <span className="text-amber-600">Sin proveedor vinculado</span>}
                      </span>
                      {!list.isActive && <Badge variant="outline">Inactiva</Badge>}
                    </th>
                  ))}
                  {canEdit && <th className="w-24 min-w-24 border-b px-2 py-2 text-center font-bold">Acciones</th>}
                </tr>
              </thead>
              <tbody>
                {rows.map((product) => {
                  const key = rowKey(product);
                  const active = editing?.key === key;
                  return (
                    <tr key={key} className="border-b hover:bg-muted/40">
                      <th scope="row" className="sticky left-0 w-44 min-w-44 max-w-44 border-r bg-card px-3 py-2 text-left font-medium sm:w-80 sm:min-w-80 sm:max-w-80">
                        <span className="block break-all font-mono text-[10px] font-bold text-primary">{product.code}</span>
                        <span className="block break-words">{product.name}</span>
                        <span className="block text-xs font-normal text-muted-foreground">{product.category || 'Sin categoría'}</span>
                      </th>
                      {columns.map((list) => {
                        const item = prices.get(cellKey(list.id, product));
                        const draft = active ? editing.values[list.id] : undefined;
                        return (
                          <td key={list.id} className="border-r px-2 py-1 text-right tabular-nums">
                            {draft ? (
                              <span className="flex items-center justify-end gap-1">
                                <select aria-label={`Moneda de ${product.name} en ${list.name}`} value={draft.currency} disabled={busy} className="h-8 shrink-0 rounded-md border border-border bg-background px-1 text-xs"
                                  onChange={(event) => setEditing({ key, values: { ...editing!.values, [list.id]: { ...draft, currency: event.target.value } } })}>
                                  <option value="NIO">C$</option>
                                  <option value="USD">$</option>
                                </select>
                                <Input inputMode="decimal" className="h-8 w-28 text-right" aria-label={`Precio de ${product.name} en ${list.name}`} value={draft.price} disabled={busy}
                                  onChange={(event) => setEditing({ key, values: { ...editing!.values, [list.id]: { ...draft, price: event.target.value } } })}
                                  onKeyDown={(event) => { if (event.key === 'Enter') void saveRow(product); if (event.key === 'Escape') setEditing(null); }} />
                              </span>
                            ) : item ? <span className="font-semibold">{money(item)}</span> : <span className="text-muted-foreground">—</span>}
                          </td>
                        );
                      })}
                      {canEdit && (
                        <td className="px-2 py-1">
                          <span className="flex justify-center gap-1">
                            {active ? (
                              <>
                                <Button type="button" variant="ghost" size="icon" className="size-8 text-emerald-600" aria-label={`Guardar precios de ${product.name}`} disabled={busy} onClick={() => void saveRow(product)}>{busy ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />}</Button>
                                <Button type="button" variant="ghost" size="icon" className="size-8 text-red-600" aria-label="Cancelar edición" disabled={busy} onClick={() => setEditing(null)}><X className="size-4" /></Button>
                              </>
                            ) : (
                              <Button type="button" variant="ghost" size="icon" className="size-8" aria-label={`Editar precios de ${product.name}`} disabled={busy || !columns.length} onClick={() => beginEdit(product)}><Pencil className="size-4" /></Button>
                            )}
                          </span>
                        </td>
                      )}
                    </tr>
                  );
                })}
                {!rows.length && <tr><td colSpan={columns.length + 2} className="p-6 text-center text-muted-foreground">No hay productos que coincidan.</td></tr>}
              </tbody>
            </Table>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
            <span>Mostrando {rows.length} de {filtered.length} productos{canEdit ? '. Con el lápiz editas la fila; una casilla vacía quita el precio.' : ''}</span>
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" className="h-8" aria-label="Página anterior" disabled={currentPage <= 1} onClick={() => { setEditing(null); setPage(currentPage - 1); }}><ChevronLeft className="size-4" /></Button>
              <span>Página {currentPage} de {totalPages}</span>
              <Button variant="outline" size="sm" className="h-8" aria-label="Página siguiente" disabled={currentPage >= totalPages} onClick={() => { setEditing(null); setPage(currentPage + 1); }}><ChevronRight className="size-4" /></Button>
            </div>
          </div>
        </>
      )}

      {dialog && <SupplierPriceListDialog key={dialog.list?.id || 'new'} list={dialog.list} canAssign={canEdit} onClose={() => setDialog(null)} />}
      <ConfirmDialog open={pending !== null} onOpenChange={(open) => { if (!open && !busy) setPending(null); }} title="Actualizar precios" confirmLabel="Actualizar"
        description={`Se actualizarán ${(pending || []).reduce((total, entry) => total + entry.rows.length, 0)} precios en ${pending?.length || 0} listas. Las casillas vacías no cambian nada.`}
        onConfirm={confirmImport} />
    </div>
  );
}
