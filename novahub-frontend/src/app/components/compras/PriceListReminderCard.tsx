import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { useAuth } from '../../contexts/AuthContext';
import { getApiErrorMessage } from '../../services/api';
import { supplierPriceListsService, type PriceReminderFrequency, type PurchaseGeneralSettings } from '../../services/supplier-price-lists.service';
import { usePurchaseGeneralSettings } from '../../hooks/usePurchaseGeneralSettings';
import { todayIso } from '../../utils/dateFormat';
import { Button } from '../ui/button';
import { Card, CardContent } from '../ui/card';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { Switch } from '../ui/switch';

const FREQUENCIES: Array<{ value: PriceReminderFrequency; label: string }> = [
  { value: 'DAILY', label: 'Diario' },
  { value: 'WEEKLY', label: 'Semanal' },
  { value: 'BIWEEKLY', label: 'Quincenal (cada 15 días)' },
  { value: 'MONTHLY', label: 'Mensual' },
  { value: 'CUSTOM', label: 'Otra frecuencia' },
];

export function PriceListReminderCard() {
  const { user } = useAuth();
  const { query, queryKey } = usePurchaseGeneralSettings();
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<PurchaseGeneralSettings | null>(null);
  const [saving, setSaving] = useState(false);
  const isAdmin = user?.isTenantAdmin === true;

  useEffect(() => { if (query.data) setDraft(query.data); }, [query.data]);

  if (!query.data?.supplierPriceListsEnabled || !draft) return null;
  const locked = !isAdmin || saving;
  const set = (changes: Partial<PurchaseGeneralSettings>) => setDraft({ ...draft, ...changes });
  const intervalValid = draft.priceReminderFrequency !== 'CUSTOM'
    || (Number.isInteger(draft.priceReminderIntervalDays) && draft.priceReminderIntervalDays >= 1 && draft.priceReminderIntervalDays <= 365);

  const save = async () => {
    setSaving(true);
    try {
      queryClient.setQueryData(queryKey, await supplierPriceListsService.saveSettings({
        priceReminderEnabled: draft.priceReminderEnabled,
        priceReminderFrequency: draft.priceReminderFrequency,
        priceReminderIntervalDays: draft.priceReminderFrequency === 'CUSTOM' ? draft.priceReminderIntervalDays : undefined,
        priceReminderTime: draft.priceReminderTime,
        priceReminderStartDate: draft.priceReminderStartDate || undefined,
      }));
      await queryClient.invalidateQueries({ queryKey: ['tenant-module'] });
      toast.success('Recordatorio guardado.');
    } catch (error) {
      toast.error(getApiErrorMessage(error, 'No se pudo guardar el recordatorio.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card className="rounded-2xl border-border/60">
      <CardContent className="space-y-4 py-4">
        <div className="flex items-start justify-between gap-4">
          <label htmlFor="priceReminderEnabled" className="min-w-0 cursor-pointer">
            <span className="block text-sm font-semibold">Recordatorio para actualizar listas de precios</span>
            <span className="mt-1 block text-sm leading-6 text-muted-foreground">Avisa a quienes pueden ver las listas. Si inician sesión después de la hora, el aviso aparece al entrar.</span>
          </label>
          <Switch id="priceReminderEnabled" className="mt-1 shrink-0" checked={draft.priceReminderEnabled} disabled={locked}
            onCheckedChange={(value) => set({ priceReminderEnabled: value })} />
        </div>
        {draft.priceReminderEnabled && (
          <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="min-w-0 space-y-1.5">
              <Label htmlFor="priceReminderFrequency">Frecuencia</Label>
              <select id="priceReminderFrequency" value={draft.priceReminderFrequency} disabled={locked}
                onChange={(event) => set({ priceReminderFrequency: event.target.value as PriceReminderFrequency })}
                className="h-10 w-full rounded-xl border border-border bg-background px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50">
                {FREQUENCIES.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
              </select>
            </div>
            {draft.priceReminderFrequency === 'CUSTOM' && (
              <div className="min-w-0 space-y-1.5">
                <Label htmlFor="priceReminderIntervalDays">Cada cuántos días</Label>
                <Input id="priceReminderIntervalDays" type="number" min={1} max={365} value={draft.priceReminderIntervalDays || ''} disabled={locked}
                  onChange={(event) => set({ priceReminderIntervalDays: Number(event.target.value) })} />
              </div>
            )}
            <div className="min-w-0 space-y-1.5">
              <Label htmlFor="priceReminderTime">Hora</Label>
              <Input id="priceReminderTime" type="time" value={draft.priceReminderTime} disabled={locked}
                onChange={(event) => set({ priceReminderTime: event.target.value })} />
            </div>
            <div className="min-w-0 space-y-1.5">
              <Label htmlFor="priceReminderStartDate">A partir del</Label>
              <Input id="priceReminderStartDate" type="date" disabled={locked}
                value={draft.priceReminderStartDate || todayIso(user?.clientTenant?.timeZone)}
                onChange={(event) => set({ priceReminderStartDate: event.target.value })} />
            </div>
          </div>
        )}
        {isAdmin && (
          <div className="flex justify-end">
            <Button type="button" disabled={saving || !intervalValid || !draft.priceReminderTime} onClick={() => void save()}>
              {saving ? 'Guardando…' : 'Guardar recordatorio'}
            </Button>
          </div>
        )}
        {!isAdmin && <p className="text-xs text-muted-foreground">Solo el administrador puede cambiar el recordatorio.</p>}
      </CardContent>
    </Card>
  );
}
