import { Table } from "@/app/components/ui/table";
import { HorizontalTableScroller } from '../ui/HorizontalTableScroller';
import { useState } from 'react';
import { History, Loader2, Pencil, Search, Tags } from 'lucide-react';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { MultiSelect } from '../ui/MultiSelect';
import { toast } from '@/app/services/toast';
import { priceListsService } from '../../services/price-lists.service';
import { formatSalesAmount } from '../../utils/salesPriceList';
import { ListPager } from '../ui/ListPager';
import { useStoredPageSize } from '../../hooks/useStoredPageSize';

type RowList = { id: string; name: string };
type RowProduct = { id: string; code: string; name: string; variants?: unknown[] };
type RowItem = { priceListId: string; productId: string; variantId?: string | null; price: number | string; currency: string; exchangeRate?: number | string };

interface Props<L extends RowList> {
  lists: L[];
  products: RowProduct[];
  items: RowItem[];
  canEdit: boolean;
  baseCurrency: string;
  onSaved: () => Promise<unknown>;
  onHistory?: (list: L) => void;
  tariffProducts?: Array<{ priceListId: string; productId: string }>;
  onVariants?: (listId: string, productId: string) => void;
  /** Editar el nombre de la lista y a quién está vinculada. */
  onEdit?: (list: L) => void;
  editTitle?: string;
  /** Muestra el botón de variantes en todos los productos, no solo en los que ya tienen. */
  variantsForAll?: boolean;
  /** Guardado propio (listas de proveedor). `null` = se vació una casilla que tenía precio. */
  onSavePrice?: (listId: string, productId: string, price: number | null) => Promise<unknown>;
  /** Aviso corto bajo el nombre de la lista. */
  listNote?: (list: L) => string | null;
  /** Vista donde se recuerdan los productos por página. */
  preferenceKey?: string;
}

const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const symbol = (currency: string) => (currency === 'USD' ? '$' : 'C$');

/** Una fila por lista (cliente) y una columna por producto. El precio se edita tocando la celda. */
export function PriceListRowsTable<L extends RowList>({ lists, products, items, canEdit, baseCurrency, onSaved, onHistory, tariffProducts = [], onVariants, onEdit, editTitle = 'Editar nombre y clientes', variantsForAll, onSavePrice, listNote, preferenceKey = 'sales.price-lists' }: Props<L>) {
  const [pageSize, setPageSize] = useStoredPageSize(preferenceKey);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<{ listId: string; productId: string; value: string } | null>(null);
  const [saving, setSaving] = useState('');
  const [productIds, setProductIds] = useState<string[]>([]);

  // El precio del producto (sin variante) es el de la fila.
  const prices = new Map(items.filter((item) => !item.variantId).map((item) => [`${item.priceListId}:${item.productId}`, item]));
  const variantPrices = new Set(items.filter((item) => item.variantId).map((item) => item.priceListId + ":" + item.productId));
  for (const tariff of tariffProducts) variantPrices.add(tariff.priceListId + ":" + tariff.productId);
  const sorted = [...products].sort((a, b) => String(a.code).localeCompare(String(b.code), 'es', { numeric: true }));
  const term = plain(search.trim());
  // Con productos elegidos se muestran sus columnas y las listas que les tienen precio.
  const chosen = sorted.filter((product) => productIds.includes(product.id));
  const matching = chosen.length ? chosen : sorted;
  const currentPage = Math.min(page, Math.max(1, Math.ceil(matching.length / pageSize)));
  const columns = matching.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const rows = lists.filter((list) => (!term || plain(list.name).includes(term))
    && (!chosen.length || chosen.some((product) => prices.has(list.id + ':' + product.id) || variantPrices.has(list.id + ':' + product.id))));

  const save = async () => {
    if (!editing || saving) return;
    const { listId, productId } = editing;
    const key = `${listId}:${productId}`;
    const current = prices.get(key);
    const text = editing.value.trim().replace(',', '.');
    const price = Number(text);
    const clearing = !text && Boolean(current) && Boolean(onSavePrice);
    if ((!text && !clearing) || (current && text && price === Number(current.price))) { setEditing(null); return; }
    if (!Number.isFinite(price) || price < 0) { toast.error('Escriba un precio válido.'); return; }
    setSaving(key);
    try {
      if (onSavePrice) await onSavePrice(listId, productId, clearing ? null : price);
      else await priceListsService.updateItem(listId, productId, {
        price, currency: current?.currency || baseCurrency, exchangeRate: Number(current?.exchangeRate) || 1, variantId: null, pricingMode: 'FIXED', marginPercent: null,
      });
      await onSaved();
      setEditing(null);
      toast.success(clearing ? 'Precio quitado' : 'Precio guardado');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo guardar el precio');
    } finally {
      setSaving('');
    }
  };

  return <div className="space-y-3">
    <div className="flex flex-col gap-2 sm:flex-row">
      <div className="relative w-full sm:w-96">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input className="h-11 pl-9" placeholder="Buscar lista de precios por nombre" aria-label="Buscar lista de precios por nombre" value={search} onChange={(event) => setSearch(event.target.value)} />
      </div>
      <div className="w-full min-w-0 sm:flex-1">
        <MultiSelect options={sorted.map((product) => ({ label: product.name, value: product.id }))} selected={chosen.map((product) => product.id)} onChange={setProductIds}
          placeholder="Todos los productos" searchPlaceholder="Buscar producto..." emptyMessage="No hay productos con ese nombre." className="min-h-11 text-sm" />
      </div>
    </div>
    <p className="text-sm text-foreground">{rows.length} de {lists.length} listas.{canEdit ? ' Toque un precio para cambiarlo; se guarda con Enter o al salir de la casilla. Escape cancela.' : ''}</p>
    <HorizontalTableScroller verticalScroll label="Precios por lista y producto" className="max-w-full rounded-xl" tableClassName="!min-h-0 !max-h-[70vh]">
      <Table bare responsiveCards={false} copyableCells={false} className="w-max min-w-full border-collapse text-sm text-foreground">
        <thead className="sticky top-0 z-20 bg-muted">
          <tr>
            <th className="sticky left-0 !z-30 w-32 min-w-32 border-b border-r bg-muted px-3 py-2 text-left font-bold sm:w-[22rem] sm:min-w-[14rem]">Lista de precios</th>
            {columns.map((product) => <th key={product.id} className="w-40 min-w-36 border-b border-r px-3 py-2 text-right font-bold">{product.name}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((list) => <tr key={list.id} className="border-b hover:bg-muted/40">
            <th scope="row" className="sticky left-0 z-10 w-32 min-w-32 max-w-32 border-r bg-card px-3 py-1 text-left font-medium sm:w-[22rem] sm:min-w-[14rem] sm:max-w-[22rem]">
              <span className="flex items-center justify-between gap-2">
                <span className="min-w-0">
                  <span className="block truncate" title={list.name}>{list.name}</span>
                  {listNote?.(list) && <span className="block truncate text-xs font-normal text-amber-600">{listNote(list)}</span>}
                </span>
                <span className="flex shrink-0 items-center">
                {onEdit && <Button type="button" variant="ghost" size="icon" className="size-7 shrink-0" aria-label={`Editar ${list.name}`} title={editTitle} onClick={() => onEdit(list)}><Pencil className="size-3.5" /></Button>}
                {onHistory && <Button type="button" variant="ghost" size="icon" className="size-7 shrink-0" aria-label={`Ver historial de ${list.name}`} title="Ver historial" onClick={() => onHistory(list)}><History className="size-3.5" /></Button>}
                </span>
              </span>
            </th>
            {columns.map((product) => {
              const key = `${list.id}:${product.id}`;
              const item = prices.get(key);
              const shown = item ? `${symbol(item.currency)} ${formatSalesAmount(item.price)}` : '—';
              const active = editing?.listId === list.id && editing.productId === product.id;
              return <td key={product.id} className="border-r px-1 py-0.5 text-right tabular-nums">
                <div className="flex items-center justify-end">
                {active ? <span className="flex items-center justify-end gap-1">
                  {saving === key && <Loader2 className="size-4 animate-spin" />}
                  <Input autoFocus data-price-cell inputMode="decimal" className="h-8 w-28 text-right" aria-label={`Precio de ${product.name} para ${list.name}`} value={editing.value} disabled={saving === key}
                    onFocus={(event) => event.target.select()}
                    onChange={(event) => setEditing({ ...editing, value: event.target.value })}
                    onKeyDown={(event) => { if (event.key === 'Enter') void save(); if (event.key === 'Escape') setEditing(null); }}
                    onBlur={() => void save()} currencyPrecision />
                </span> : canEdit
                  ? <button type="button" className="w-full rounded-md px-2 py-1.5 text-right hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-label={`Cambiar precio de ${product.name} para ${list.name}: ${shown}`}
                    onClick={() => { if (!saving) setEditing({ listId: list.id, productId: product.id, value: item ? String(Number(item.price)) : '' }); }}>{shown}</button>
                  : <span className="block px-2 py-1.5">{shown}</span>}
                {onVariants && !active && (variantsForAll || product.variants?.length || variantPrices.has(key)) ? (
                  <Button type="button" size="icon" variant="ghost" className="size-7 shrink-0"
                    title="Abrir variantes de precio" aria-label={'Variantes de precio de ' + product.name + ' para ' + list.name}
                    onClick={() => onVariants(list.id, product.id)}><Tags className="size-4" aria-hidden="true" /></Button>
                ) : null}
                </div>
              </td>;
            })}
          </tr>)}
          {!rows.length && <tr><td colSpan={columns.length + 1} className="p-6 text-center">No hay listas que coincidan.</td></tr>}
        </tbody>
      </Table>
    </HorizontalTableScroller>
    <ListPager page={currentPage} pageSize={pageSize} shown={columns.length} total={matching.length} itemLabel="productos" onPageChange={setPage} onPageSizeChange={setPageSize} />
  </div>;
}
