import { useEffect, useRef, useState } from 'react';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, Pencil, Plus, Star, Tags, Trash2, Truck, Upload } from 'lucide-react';
import { toast } from 'sonner';
import * as XLSX from 'xlsx';
import { useAuth } from '../../contexts/AuthContext';
import { getApiErrorMessage } from '../../services/api';
import { supplierPriceListsService, type SupplierPriceItem, type SupplierPriceList } from '../../services/supplier-price-lists.service';
import { buildDownloadFileName } from '../../utils/exportFileNames';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { Card, CardContent } from '../ui/card';
import { Combobox } from '../ui/Combobox';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../ui/dialog';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { Switch } from '../ui/switch';
import { cn } from '../ui/utils';

const symbol = (currency: string) => (currency === 'USD' ? '$' : 'C$');

/** Precio editable en la fila: guarda al salir del campo o con Enter. */
function PriceCell({ item, disabled, onSave }: { item: SupplierPriceItem; disabled: boolean; onSave: (price: number, currency: string) => void }) {
  const [price, setPrice] = useState(String(item.price));
  const [currency, setCurrency] = useState(item.currency);
  useEffect(() => { setPrice(String(item.price)); setCurrency(item.currency); }, [item.price, item.currency]);
  const commit = (nextCurrency = currency) => {
    const value = Number(price);
    if (price.trim() === '' || !Number.isFinite(value) || value < 0) { setPrice(String(item.price)); return; }
    if (value !== item.price || nextCurrency !== item.currency) onSave(value, nextCurrency);
  };
  return (
    <div className="flex min-w-0 items-center gap-2">
      <select aria-label={`Moneda de ${item.name}`} value={currency} disabled={disabled}
        onChange={(event) => { setCurrency(event.target.value); commit(event.target.value); }}
        className="h-9 shrink-0 rounded-lg border border-border bg-background px-2 text-xs">
        <option value="NIO">C$</option>
        <option value="USD">$</option>
      </select>
      <Input aria-label={`Precio de ${item.name}`} inputMode="decimal" value={price} disabled={disabled} className="h-9 w-32 min-w-0 text-right tabular-nums"
        onChange={(event) => setPrice(event.target.value.replace(',', '.'))} onBlur={() => commit()}
        onKeyDown={(event) => { if (event.key === 'Enter') event.currentTarget.blur(); }} />
    </div>
  );
}

export function SupplierPriceListsView() {
  const { user, canPerform } = useAuth();
  const queryClient = useQueryClient();
  const tenant = user?.tenantId;
  const canCreate = canPerform('PURCHASES_PRICE_LISTS', 'create');
  const canEdit = canPerform('PURCHASES_PRICE_LISTS', 'edit');
  const canImport = canPerform('PURCHASES_PRICE_LISTS', 'import');
  const rootKey = ['purchases', 'supplier-price-lists', tenant];

  const [selectedId, setSelectedId] = useState('');
  const [form, setForm] = useState<{ id?: string; name: string; description: string; isActive: boolean } | null>(null);
  const [links, setLinks] = useState<Map<string, boolean> | null>(null);
  const [linkSearch, setLinkSearch] = useState('');
  const [productSearch, setProductSearch] = useState('');
  const [newProduct, setNewProduct] = useState('');
  const [newPrice, setNewPrice] = useState('');
  const [newCurrency, setNewCurrency] = useState('NIO');
  const [filter, setFilter] = useState('');
  const [removing, setRemoving] = useState<SupplierPriceItem | null>(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const listsQuery = useQuery({ queryKey: [...rootKey, 'lists'], queryFn: () => supplierPriceListsService.list(), enabled: Boolean(tenant) });
  const lists = listsQuery.data || [];
  const selected: SupplierPriceList | undefined = lists.find((list) => list.id === selectedId) || lists[0];
  const itemsQuery = useQuery({
    queryKey: [...rootKey, 'items', selected?.id],
    queryFn: () => supplierPriceListsService.items(selected!.id),
    enabled: Boolean(selected?.id),
  });
  const suppliersQuery = useQuery({ queryKey: [...rootKey, 'suppliers'], queryFn: () => supplierPriceListsService.supplierOptions(), enabled: links !== null });
  const productsQuery = useQuery({
    queryKey: [...rootKey, 'products', productSearch],
    queryFn: () => supplierPriceListsService.productOptions(productSearch),
    enabled: Boolean(selected?.id) && canEdit,
    placeholderData: keepPreviousData,
  });
  const products = productsQuery.data || [];
  const productValue = (item: { productId: string; variantId: string | null }) => `${item.productId}|${item.variantId || ''}`;
  const [pickedLabel, setPickedLabel] = useState('');

  const items = (itemsQuery.data || []).filter((item) => `${item.code} ${item.name}`.toLowerCase().includes(filter.trim().toLowerCase()));

  const run = async (action: () => Promise<unknown>, success?: string) => {
    setBusy(true);
    try {
      await action();
      // La orden de compra lee estas mismas listas.
      await queryClient.invalidateQueries({ queryKey: ['purchases', 'supplier-price-lists'] });
      if (success) toast.success(success);
      return true;
    } catch (error) {
      toast.error(getApiErrorMessage(error, 'No se pudo completar la acción.'));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const saveList = async () => {
    if (!form) return;
    const body = { name: form.name.trim(), description: form.description.trim() };
    if (!body.name) { toast.error('Escribe el nombre de la lista.'); return; }
    const done = await run(async () => {
      if (form.id) await supplierPriceListsService.update(form.id, { ...body, isActive: form.isActive });
      else setSelectedId((await supplierPriceListsService.create(body)).id);
    }, 'Lista guardada.');
    if (done) setForm(null);
  };

  const addItem = async () => {
    const [productId, variantId] = newProduct.split('|');
    const price = Number(newPrice);
    if (!selected || !productId) { toast.error('Elige un producto.'); return; }
    if (newPrice.trim() === '' || !Number.isFinite(price) || price < 0) { toast.error('Escribe un precio válido.'); return; }
    const done = await run(() => supplierPriceListsService.saveItem(selected.id, { productId, variantId: variantId || null, price, currency: newCurrency }), 'Precio agregado.');
    if (done) { setNewProduct(''); setNewPrice(''); setPickedLabel(''); }
  };

  const downloadTemplate = () => {
    const rows = (itemsQuery.data || []).map((item) => [item.code, item.name, item.price, item.currency]);
    const sheet = XLSX.utils.aoa_to_sheet([['Código', 'Producto', 'Precio', 'Moneda'], ...rows]);
    sheet['!cols'] = [{ wch: 18 }, { wch: 44 }, { wch: 14 }, { wch: 10 }];
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, sheet, 'Precios');
    XLSX.writeFile(book, buildDownloadFileName(['precios_proveedor', selected?.name || ''], 'xlsx'));
  };

  const importFile = async (file: File) => {
    if (!selected) return;
    try {
      const book = XLSX.read(await file.arrayBuffer());
      const raw = XLSX.utils.sheet_to_json<Record<string, unknown>>(book.Sheets[book.SheetNames[0]], { defval: '' });
      const rows = raw
        .map((row) => ({ code: String(row['Código'] ?? row['Codigo'] ?? '').trim(), price: Number(row['Precio']), currency: String(row['Moneda'] || 'NIO').trim().toUpperCase(), blank: String(row['Precio'] ?? '') === '' }))
        .filter((row) => row.code && !row.blank && Number.isFinite(row.price) && row.price >= 0)
        .map(({ code, price, currency }) => ({ code, price, currency }));
      if (!rows.length) { toast.error('El archivo no tiene filas con «Código» y «Precio».'); return; }
      await run(async () => {
        const result = await supplierPriceListsService.importItems(selected.id, rows);
        toast.success(`${result.saved} precios cargados.`);
        if (result.unknown.length) toast.warning(`Sin producto para: ${result.unknown.slice(0, 8).join(', ')}${result.unknown.length > 8 ? '…' : ''}`);
      });
    } catch {
      toast.error('No se pudo leer el archivo.');
    }
  };

  const saveLinks = async () => {
    if (!selected || !links) return;
    const done = await run(() => supplierPriceListsService.setSuppliers(selected.id, [...links].map(([supplierId, isPrimary]) => ({ supplierId, isPrimary }))), 'Proveedores actualizados.');
    if (done) setLinks(null);
  };

  const supplierRows = (suppliersQuery.data || []).filter((supplier) => `${supplier.code} ${supplier.name}`.toLowerCase().includes(linkSearch.trim().toLowerCase()));

  return (
    <div className="min-w-0 max-w-full space-y-4">
      <div className="flex min-w-0 flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="flex min-w-0 items-center gap-3">
          <Tags className="size-6 shrink-0 text-primary" aria-hidden />
          <div className="min-w-0">
            <h2 className="nh-module-title">Listas de precios de proveedor</h2>
            <p className="text-sm text-muted-foreground">Precios a los que te venden, según proveedor y origen.</p>
          </div>
        </div>
        {canCreate && <Button onClick={() => setForm({ name: '', description: '', isActive: true })}><Plus className="size-4" /> Nueva lista</Button>}
      </div>

      {listsQuery.isLoading && <p role="status" className="text-sm text-muted-foreground">Cargando listas…</p>}
      {listsQuery.isError && <p role="alert" className="text-sm text-destructive">{getApiErrorMessage(listsQuery.error, 'No se pudieron cargar las listas.')}</p>}
      {listsQuery.isSuccess && lists.length === 0 && (
        <Card className="rounded-2xl"><CardContent className="py-10 text-center text-sm text-muted-foreground">Aún no hay listas. Crea la primera, por ejemplo con el proveedor y el origen en el nombre.</CardContent></Card>
      )}

      {lists.length > 0 && (
        <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-[280px_minmax(0,1fr)]">
          <ul className="min-w-0 space-y-2">
            {lists.map((list) => (
              <li key={list.id}>
                <button type="button" aria-pressed={list.id === selected?.id} onClick={() => { setSelectedId(list.id); setFilter(''); }}
                  className={cn('w-full rounded-2xl border p-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-primary', list.id === selected?.id ? 'border-primary bg-primary/10' : 'border-border bg-card hover:bg-muted/50')}>
                  <span className="flex items-center justify-between gap-2">
                    <span className="min-w-0 break-words text-sm font-semibold">{list.name}</span>
                    {!list.isActive && <Badge variant="outline" className="shrink-0">Inactiva</Badge>}
                  </span>
                  <span className="mt-1 block text-xs text-muted-foreground">{list.itemCount} productos · {list.suppliers.length} proveedores</span>
                </button>
              </li>
            ))}
          </ul>

          {selected && (
            <Card className="min-w-0 rounded-2xl">
              <CardContent className="space-y-4 py-5">
                <div className="flex min-w-0 flex-col gap-3 md:flex-row md:items-start md:justify-between">
                  <div className="min-w-0">
                    <h3 className="break-words text-lg font-semibold">{selected.name}</h3>
                    {selected.description && <p className="text-sm text-muted-foreground">{selected.description}</p>}
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {selected.suppliers.length === 0 && <span className="text-xs text-muted-foreground">Sin proveedores vinculados: no aparecerá en ninguna compra.</span>}
                      {selected.suppliers.map((supplier) => (
                        <Badge key={supplier.id} variant="secondary" className="max-w-full whitespace-normal">{supplier.isPrimary && <Star className="mr-1 size-3 fill-current" aria-label="Lista principal" />}{supplier.name}</Badge>
                      ))}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {canEdit && <Button variant="outline" size="sm" onClick={() => { setLinkSearch(''); setLinks(new Map(selected.suppliers.map((supplier) => [supplier.id, Boolean(supplier.isPrimary)]))); }}><Truck className="size-4" /> Proveedores</Button>}
                    {canEdit && <Button variant="outline" size="sm" onClick={() => setForm({ id: selected.id, name: selected.name, description: selected.description || '', isActive: selected.isActive })}><Pencil className="size-4" /> Editar</Button>}
                    <Button variant="outline" size="sm" onClick={downloadTemplate} disabled={itemsQuery.isLoading}><Download className="size-4" /> Excel</Button>
                    {canImport && <Button variant="outline" size="sm" disabled={busy} onClick={() => fileRef.current?.click()}><Upload className="size-4" /> Importar</Button>}
                    <input ref={fileRef} type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ''; if (file) void importFile(file); }} />
                  </div>
                </div>

                {canEdit && (
                  <div className="grid min-w-0 grid-cols-1 items-end gap-2 rounded-2xl border border-border/60 p-3 md:grid-cols-[minmax(0,1fr)_90px_140px_auto]">
                    <div className="min-w-0 space-y-1">
                      <Label>Producto</Label>
                      <Combobox ariaLabel="Producto para agregar a la lista" value={newProduct} placeholder={pickedLabel || 'Buscar producto'} onSearchChange={setProductSearch}
                        onChange={(value) => { setNewProduct(value); const found = products.find((product) => productValue(product) === value); setPickedLabel(found?.name || ''); }}
                        options={products.map((product) => ({ value: productValue(product), label: product.name, description: product.code }))} />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="supplier-price-currency">Moneda</Label>
                      <select id="supplier-price-currency" value={newCurrency} onChange={(event) => setNewCurrency(event.target.value)} className="h-9 w-full rounded-lg border border-border bg-background px-2 text-sm">
                        <option value="NIO">C$</option>
                        <option value="USD">$</option>
                      </select>
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="supplier-price-value">Precio</Label>
                      <Input id="supplier-price-value" inputMode="decimal" value={newPrice} onChange={(event) => setNewPrice(event.target.value.replace(',', '.'))} onKeyDown={(event) => { if (event.key === 'Enter') void addItem(); }} />
                    </div>
                    <Button onClick={() => void addItem()} disabled={busy}><Plus className="size-4" /> Agregar</Button>
                  </div>
                )}

                <Input aria-label="Buscar en la lista" placeholder="Buscar en esta lista…" value={filter} onChange={(event) => setFilter(event.target.value)} />
                {itemsQuery.isLoading && <p role="status" className="text-sm text-muted-foreground">Cargando precios…</p>}
                {itemsQuery.isError && <p role="alert" className="text-sm text-destructive">{getApiErrorMessage(itemsQuery.error, 'No se pudieron cargar los precios.')}</p>}
                {itemsQuery.isSuccess && items.length === 0 && <p className="py-6 text-center text-sm text-muted-foreground">No hay precios que mostrar.</p>}
                <ul className="divide-y divide-border/60">
                  {items.map((item) => (
                    <li key={item.id} className="flex min-w-0 flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
                      <div className="min-w-0">
                        <p className="break-words text-sm font-semibold">{item.name}</p>
                        <p className="text-xs text-muted-foreground">{item.code} · actualizado {new Date(item.updatedAt).toLocaleDateString('es-NI')}</p>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        {canEdit
                          ? <PriceCell item={item} disabled={busy} onSave={(price, currency) => void run(() => supplierPriceListsService.saveItem(selected.id, { productId: item.productId, variantId: item.variantId, price, currency }), 'Precio actualizado.')} />
                          : <span className="font-semibold tabular-nums">{symbol(item.currency)} {item.price.toLocaleString('es-NI', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}</span>}
                        {canEdit && <Button variant="ghost" size="icon" aria-label={`Quitar ${item.name} de la lista`} disabled={busy} onClick={() => setRemoving(item)}><Trash2 className="size-4 text-destructive" /></Button>}
                      </div>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          )}
        </div>
      )}

      <Dialog open={form !== null} onOpenChange={(open) => { if (!open && !busy) setForm(null); }}>
        <DialogContent className="w-[calc(100vw-2rem)] max-w-md">
          <DialogHeader>
            <DialogTitle>{form?.id ? 'Editar lista' : 'Nueva lista'}</DialogTitle>
            <DialogDescription>El nombre es lo que verás al hacer la compra.</DialogDescription>
          </DialogHeader>
          {form && (
            <div className="space-y-3">
              <div className="space-y-1"><Label htmlFor="list-name">Nombre</Label><Input id="list-name" maxLength={120} value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} /></div>
              <div className="space-y-1"><Label htmlFor="list-description">Descripción (opcional)</Label><Input id="list-description" maxLength={500} value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} /></div>
              {form.id && <div className="flex items-center justify-between gap-3"><Label htmlFor="list-active">Activa</Label><Switch id="list-active" checked={form.isActive} onCheckedChange={(isActive) => setForm({ ...form, isActive })} /></div>}
            </div>
          )}
          <DialogFooter><Button variant="outline" onClick={() => setForm(null)} disabled={busy}>Cancelar</Button><Button onClick={() => void saveList()} disabled={busy}>Guardar</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={links !== null} onOpenChange={(open) => { if (!open && !busy) setLinks(null); }}>
        <DialogContent className="flex max-h-[90vh] w-[calc(100vw-2rem)] max-w-lg flex-col">
          <DialogHeader>
            <DialogTitle>Proveedores de «{selected?.name}»</DialogTitle>
            <DialogDescription>Marca quiénes venden con esta lista. La estrella la deja como principal del proveedor.</DialogDescription>
          </DialogHeader>
          <Input aria-label="Buscar proveedor" placeholder="Buscar proveedor…" value={linkSearch} onChange={(event) => setLinkSearch(event.target.value)} />
          <ul className="min-h-0 flex-1 divide-y divide-border/60 overflow-y-auto">
            {suppliersQuery.isLoading && <li className="py-3 text-sm text-muted-foreground">Cargando proveedores…</li>}
            {links && supplierRows.map((supplier) => {
              const linked = links.has(supplier.id);
              const primary = links.get(supplier.id) === true;
              const toggle = () => { const next = new Map(links); if (linked) next.delete(supplier.id); else next.set(supplier.id, false); setLinks(next); };
              return (
                <li key={supplier.id} className="flex items-center gap-3 py-2">
                  <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 text-sm">
                    <input type="checkbox" checked={linked} onChange={toggle} className="size-4 shrink-0 accent-[var(--primary)]" />
                    <span className="min-w-0 break-words">{supplier.name} <span className="text-xs text-muted-foreground">{supplier.code}</span></span>
                  </label>
                  <Button variant="ghost" size="icon" disabled={!linked} aria-pressed={primary} aria-label={`Lista principal de ${supplier.name}`} onClick={() => setLinks(new Map(links).set(supplier.id, !primary))}>
                    <Star className={cn('size-4', primary && 'fill-current text-primary')} />
                  </Button>
                </li>
              );
            })}
          </ul>
          <DialogFooter><Button variant="outline" onClick={() => setLinks(null)} disabled={busy}>Cancelar</Button><Button onClick={() => void saveLinks()} disabled={busy}>Guardar</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog open={removing !== null} onOpenChange={(open) => { if (!open) setRemoving(null); }} title="Quitar precio" variant="destructive" confirmLabel="Quitar"
        description={`Se quitará «${removing?.name}» de la lista. Las compras ya guardadas no cambian.`}
        onConfirm={async () => { if (removing && selected) await run(() => supplierPriceListsService.removeItem(selected.id, removing.id), 'Precio quitado.'); setRemoving(null); }} />
    </div>
  );
}
