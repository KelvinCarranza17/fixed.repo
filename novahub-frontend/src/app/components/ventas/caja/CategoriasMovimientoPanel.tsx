import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Loader2, Plus, Tags, Trash2, X } from 'lucide-react';
import { toast } from '@/app/services/toast';
import { useAuth } from '../../../contexts/AuthContext';
import { cashMovementCategoriesKey, useCashMovementCategories } from '../../../hooks/useCashMovementCategories';
import { posCashOptionsKey, usePosCashOptions } from '../../../hooks/usePosCashOptions';
import { getApiErrorMessage } from '../../../services/api';
import { cajaService, type CashMovementCategory } from '../../../services/caja.service';
import { Button } from '../../ui/button';
import { Input } from '../../ui/input';
import { Switch } from '../../ui/switch';

const newId = () => globalThis.crypto?.randomUUID?.() || `m-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

/** Categorías de los movimientos de caja y, si la categoría las usa, sus opciones. */
export function CategoriasMovimientoPanel({ canConfigure }: { canConfigure: boolean }) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const query = useCashMovementCategories();
  const [drafts, setDrafts] = useState<CashMovementCategory[] | null>(null);
  const [newOption, setNewOption] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const categories = drafts ?? query.data ?? [];
  const posOptions = usePosCashOptions();
  const [savingPos, setSavingPos] = useState(false);

  const togglePosMovement = async (value: boolean) => {
    setSavingPos(true);
    try {
      const saved = await cajaService.updatePosOptions({ posCashMovement: value });
      queryClient.setQueryData(posCashOptionsKey(user?.clientTenantId || user?.tenantId), saved);
      toast.success(value ? 'El botón de movimiento se muestra en Facturación por Caja' : 'Botón de movimiento oculto en Facturación por Caja');
    } catch (error) {
      toast.error(getApiErrorMessage(error, 'Error al guardar el ajuste'));
    } finally {
      setSavingPos(false);
    }
  };

  const change = (next: CashMovementCategory[]) => setDrafts(next);
  const patch = (id: string, value: Partial<CashMovementCategory>) =>
    change(categories.map((item) => (item.id === id ? { ...item, ...value } : item)));

  const addOption = (category: CashMovementCategory) => {
    const name = (newOption[category.id] || '').trim();
    if (!name) return;
    patch(category.id, { options: [...category.options, { id: newId(), name }] });
    setNewOption((current) => ({ ...current, [category.id]: '' }));
  };

  const save = async () => {
    setSaving(true);
    try {
      // Una opción escrita pero sin pulsar «Agregar» también se guarda.
      const payload = categories.map((category) => {
        const pending = category.hasOptions ? (newOption[category.id] || '').trim() : '';
        return pending ? { ...category, options: [...category.options, { id: newId(), name: pending }] } : category;
      });
      const saved = await cajaService.updateMovementCategories(payload);
      queryClient.setQueryData(cashMovementCategoriesKey(user?.clientTenantId || user?.tenantId), saved);
      setDrafts(null);
      setNewOption({});
      toast.success('Categorías guardadas');
    } catch (error) {
      toast.error(getApiErrorMessage(error, 'Error al guardar las categorías'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-w-0 rounded-xl border border-border/60 bg-muted/20 p-4">
      <p className="flex items-center gap-2 text-xs font-black uppercase tracking-widest text-foreground">
        <Tags className="size-4 text-primary" /> Categorías de movimientos de caja
      </p>
      <p className="mt-1 text-[11px] text-muted-foreground">
        Clasifican las entradas y salidas del turno. Ejemplo: «Movimientos bancarios» con las opciones BAC, Lafise y Banpro.
      </p>

      <div className="mt-3 flex min-w-0 items-start justify-between gap-3 rounded-xl border border-border/50 bg-background/40 px-3 py-2.5">
        <label htmlFor="pos-cash-movement" className="min-w-0 cursor-pointer">
          <span className="block text-xs font-bold text-foreground">Movimiento de caja en Facturación por Caja</span>
          <span className="block text-[11px] text-muted-foreground">Muestra el botón «Movimiento» junto a «Arqueo», para registrar entradas y salidas sin ir a Control de Caja.</span>
        </label>
        <Switch id="pos-cash-movement" className="shrink-0" checked={posOptions.data?.posCashMovement === true} disabled={!canConfigure || savingPos || !posOptions.isSuccess} onCheckedChange={(value) => void togglePosMovement(value)} />
      </div>

      {posOptions.isError && (
        <div role="alert" className="mt-2 flex flex-wrap items-center gap-2 text-xs font-bold text-destructive">
          {getApiErrorMessage(posOptions.error, 'No se pudo cargar el ajuste de Facturación por Caja')}
          <Button type="button" variant="outline" size="sm" onClick={() => void posOptions.refetch()}>Reintentar</Button>
        </div>
      )}

      <div className="mt-3 space-y-2.5">
        {query.isPending && <div className="flex justify-center py-4"><Loader2 className="size-5 animate-spin text-primary" /></div>}
        {query.isError && (
          <div role="alert" className="flex flex-wrap items-center gap-2 text-xs font-bold text-destructive">
            No se pudieron cargar las categorías.
            <Button type="button" variant="outline" size="sm" onClick={() => void query.refetch()}>Reintentar</Button>
          </div>
        )}
        {query.isSuccess && categories.length === 0 && (
          <div className="rounded-xl border border-dashed border-border/60 bg-background/30 px-3 py-4 text-center text-[11px] text-muted-foreground">
            Sin categorías. Los movimientos se registran sin clasificar.
          </div>
        )}
        {categories.map((category) => (
          <div key={category.id} className="space-y-2 rounded-xl border border-border/50 bg-background/40 px-3 py-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <Input
                className="h-8 min-w-40 flex-1 text-xs font-bold"
                aria-label="Nombre de la categoría"
                placeholder="Nombre de la categoría"
                disabled={!canConfigure}
                value={category.name}
                onChange={(event) => patch(category.id, { name: event.target.value })}
              />
              <label className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-widest text-muted-foreground">
                <Switch checked={category.hasOptions} disabled={!canConfigure} onCheckedChange={(value) => patch(category.id, { hasOptions: value })} /> Con opciones
              </label>
              {canConfigure && <Button type="button" variant="ghost" size="icon" className="size-8 shrink-0 text-destructive hover:text-destructive" aria-label={`Quitar la categoría ${category.name}`} title="Quitar categoría" onClick={() => change(categories.filter((item) => item.id !== category.id))}>
                <Trash2 className="size-3.5" />
              </Button>}
            </div>
            {category.hasOptions && (
              <div className="space-y-2">
                <div className="flex flex-wrap gap-1.5">
                  {category.options.map((option) => (
                    <span key={option.id} className="flex max-w-full items-center gap-1 rounded-lg border border-border/60 bg-muted/30 py-1 pl-2 pr-1 text-xs font-bold">
                      <span className="min-w-0 break-words">{option.name}</span>
                      {canConfigure && <button type="button" className="rounded p-0.5 text-muted-foreground hover:text-destructive focus-visible:ring-2 focus-visible:ring-ring" aria-label={`Quitar la opción ${option.name}`} onClick={() => patch(category.id, { options: category.options.filter((item) => item.id !== option.id) })}>
                        <X className="size-3" />
                      </button>}
                    </span>
                  ))}
                </div>
                {canConfigure && <div className="flex gap-2">
                  <Input
                    className="h-8 min-w-0 flex-1 text-xs"
                    aria-label={`Nueva opción de ${category.name}`}
                    placeholder="Nueva opción (ej. BAC)"
                    value={newOption[category.id] || ''}
                    onChange={(event) => setNewOption((current) => ({ ...current, [category.id]: event.target.value }))}
                    onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); addOption(category); } }}
                  />
                  <Button type="button" variant="outline" size="sm" className="h-8 shrink-0" onClick={() => addOption(category)}>Agregar</Button>
                </div>}
              </div>
            )}
          </div>
        ))}
        {canConfigure && query.isSuccess && <Button type="button" variant="outline" size="sm" className="h-8 gap-1.5 text-[10px] font-black uppercase tracking-widest" onClick={() => change([...categories, { id: newId(), name: '', hasOptions: false, options: [] }])}>
          <Plus className="size-3.5" /> Agregar categoría
        </Button>}
      </div>

      {canConfigure && <div className="mt-4 flex justify-end">
        <Button size="sm" className="h-8 gap-1.5 text-[10px] font-black uppercase tracking-widest" disabled={saving || !query.isSuccess} onClick={() => void save()}>
          {saving ? <Loader2 className="size-3.5 animate-spin" /> : <CheckCircle2 className="size-3.5" />} Guardar categorías
        </Button>
      </div>}
    </div>
  );
}
