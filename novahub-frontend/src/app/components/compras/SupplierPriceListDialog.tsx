import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, Search, Star } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '../../contexts/AuthContext';
import { getApiErrorMessage } from '../../services/api';
import { supplierPriceListsService, type SupplierPriceList } from '../../services/supplier-price-lists.service';
import { Button } from '../ui/button';
import { Checkbox } from '../ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../ui/dialog';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { Switch } from '../ui/switch';
import { cn } from '../ui/utils';

interface Props {
  /** Lista a editar; sin ella se crea una nueva. */
  list?: SupplierPriceList;
  canAssign: boolean;
  onClose: () => void;
}

/** Crear o editar una lista: nombre y proveedores que venden con ella. */
export function SupplierPriceListDialog({ list, canAssign, onClose }: Props) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [listId, setListId] = useState(list?.id);
  const [name, setName] = useState(list?.name || '');
  const [description, setDescription] = useState(list?.description || '');
  const [isActive, setIsActive] = useState(list?.isActive ?? true);
  const [links, setLinks] = useState(() => new Map((list?.suppliers || []).map((supplier) => [supplier.id, Boolean(supplier.isPrimary)])));
  const [linksChanged, setLinksChanged] = useState(false);
  const [search, setSearch] = useState('');
  const [saving, setSaving] = useState(false);

  const suppliersQuery = useQuery({
    queryKey: ['purchases', 'supplier-price-lists', user?.tenantId, 'suppliers'],
    queryFn: () => supplierPriceListsService.supplierOptions(),
    enabled: canAssign,
  });
  const term = search.trim().toLowerCase();
  const suppliers = (suppliersQuery.data || []).filter((supplier) => `${supplier.code} ${supplier.name}`.toLowerCase().includes(term));

  const changeLinks = (change: (next: Map<string, boolean>) => void) => {
    const next = new Map(links);
    change(next);
    setLinks(next);
    setLinksChanged(true);
  };

  const save = async () => {
    const trimmed = name.trim();
    if (!trimmed || saving) return;
    setSaving(true);
    try {
      const body = { name: trimmed, description: description.trim() };
      let id = listId;
      if (id) {
        await supplierPriceListsService.update(id, { ...body, isActive });
      } else {
        id = (await supplierPriceListsService.create(body)).id;
        // Si falla la asignación, el diálogo queda editando la lista ya creada.
        setListId(id);
      }
      if (canAssign && linksChanged) {
        await supplierPriceListsService.setSuppliers(id, [...links].map(([supplierId, isPrimary]) => ({ supplierId, isPrimary })));
      }
      toast.success(list ? 'Lista de precios actualizada' : 'Lista de precios creada');
      onClose();
    } catch (error) {
      toast.error(getApiErrorMessage(error, 'No se pudo guardar la lista de precios.'));
    } finally {
      await queryClient.invalidateQueries({ queryKey: ['purchases', 'supplier-price-lists'] });
      setSaving(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !saving) onClose(); }}>
      <DialogContent className="max-h-[90vh] w-[calc(100vw-1.5rem)] !max-w-[40rem] overflow-y-auto p-4 sm:p-6">
        <DialogHeader>
          <DialogTitle>{list ? 'Editar lista de precios' : 'Nueva lista de precios'}</DialogTitle>
          <DialogDescription>El nombre es lo que verás al hacer la compra. La lista solo aparece en las órdenes de compra de los proveedores que marques.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-1">
          <Label htmlFor="supplier-list-name">Nombre</Label>
          <Input id="supplier-list-name" autoFocus maxLength={120} placeholder="Nombre (ej. Importado)" value={name} disabled={saving} onChange={(event) => setName(event.target.value)} />
        </div>
        <div className="grid gap-1">
          <Label htmlFor="supplier-list-description">Descripción (opcional)</Label>
          <Input id="supplier-list-description" maxLength={500} value={description} disabled={saving} onChange={(event) => setDescription(event.target.value)} />
        </div>
        {listId && (
          <div className="flex items-center justify-between gap-3">
            <Label htmlFor="supplier-list-active">Activa</Label>
            <Switch id="supplier-list-active" checked={isActive} disabled={saving} onCheckedChange={setIsActive} />
          </div>
        )}
        {canAssign && (
          <div className="grid min-w-0 gap-2">
            <p className="text-sm font-medium">Proveedores con esta lista ({links.size})</p>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input className="pl-9" aria-label="Buscar proveedor" placeholder="Buscar proveedor por nombre o código" value={search} onChange={(event) => setSearch(event.target.value)} />
            </div>
            <div className="max-h-[35vh] min-h-32 overflow-y-auto rounded-xl border">
              {suppliersQuery.isLoading ? <p className="p-6 text-center text-sm text-muted-foreground">Cargando proveedores…</p>
                : suppliersQuery.isError ? <p className="p-6 text-center text-sm text-destructive">No se pudieron cargar los proveedores. Intenta de nuevo.</p>
                : !suppliers.length ? <p className="p-6 text-center text-sm text-muted-foreground">No hay proveedores con ese filtro.</p>
                : suppliers.map((supplier) => {
                  const linked = links.has(supplier.id);
                  const primary = links.get(supplier.id) === true;
                  return (
                    <div key={supplier.id} className="flex items-center gap-2 border-b px-3 py-1 last:border-b-0 hover:bg-muted/50">
                      <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 py-1">
                        <Checkbox checked={linked} disabled={saving} onCheckedChange={(value) => changeLinks((next) => { if (value === true) next.set(supplier.id, false); else next.delete(supplier.id); })} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium">{supplier.name}</span>
                          <span className="block truncate text-xs text-muted-foreground">{supplier.code}</span>
                        </span>
                      </label>
                      <Button type="button" variant="ghost" size="icon" disabled={!linked || saving} aria-pressed={primary} title="Lista principal del proveedor"
                        aria-label={`Lista principal de ${supplier.name}`} onClick={() => changeLinks((next) => next.set(supplier.id, !primary))}>
                        <Star className={cn('size-4', primary && 'fill-current text-primary')} />
                      </Button>
                    </div>
                  );
                })}
            </div>
            <p className="text-xs text-muted-foreground">La estrella la deja como principal: la orden de compra toma su precio automáticamente.</p>
          </div>
        )}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose} disabled={saving}>Cancelar</Button>
          <Button type="button" onClick={() => void save()} disabled={saving || !name.trim()}>
            {saving && <Loader2 className="mr-2 size-4 animate-spin" />}{listId ? 'Guardar cambios' : 'Crear lista'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
