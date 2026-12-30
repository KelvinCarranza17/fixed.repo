import { useEffect, useState } from 'react';
import { openingBalanceCorrectionService, type OpeningBalanceData } from '../../services/opening-balance-correction.service';
import { getApiErrorMessage } from '../../services/api';
import { toast } from '../../services/toast';
import { formatCurrencyAmount } from '../../utils/currency';
import { Button } from '../ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../ui/dialog';
import { Input } from '../ui/input';

type Form = { disbursedAmount: string; creditTotal: string; amount: string; overdueAmount: string; dueDate: string; reason: string };

const text = (value: number | null) => value === null || value === undefined ? '' : String(value);
const numberOrNull = (value: string) => value.trim() === '' ? null : Number(value);

export function ForceSalesBalanceCorrectionDialog({ customerId, customerName, onClose, onSaved }: {
  customerId: string;
  customerName: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [balance, setBalance] = useState<OpeningBalanceData | null>(null);
  const [form, setForm] = useState<Form>({ disbursedAmount: '', creditTotal: '', amount: '', overdueAmount: '', dueDate: '', reason: '' });
  const [loadError, setLoadError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    openingBalanceCorrectionService.get(customerId)
      .then((data) => {
        if (!active) return;
        setBalance(data);
        setForm({ disbursedAmount: text(data.disbursedAmount), creditTotal: text(data.creditTotal), amount: text(data.amount), overdueAmount: text(data.overdueAmount), dueDate: data.dueDate || '', reason: '' });
      })
      .catch((error) => { if (active) setLoadError(getApiErrorMessage(error, 'No se pudo consultar el saldo del cliente.')); });
    return () => { active = false; };
  }, [customerId]);

  const money = (value: number) => formatCurrencyAmount(value, balance?.currency || 'NIO');
  const amount = numberOrNull(form.amount);
  const overdue = numberOrNull(form.overdueAmount);
  const creditTotal = numberOrNull(form.creditTotal);
  const disbursed = numberOrNull(form.disbursedAmount);
  const pending = balance && amount !== null ? Math.round((amount - balance.appliedAmount) * 100) / 100 : null;

  const problem = !balance ? ''
    : amount === null || [amount, overdue, creditTotal, disbursed].some((value) => value !== null && !(value >= 0)) ? 'Escribe montos válidos.'
      : amount < balance.appliedAmount ? 'El saldo no puede ser menor que lo ya abonado.'
        : overdue !== null && overdue > amount ? 'La mora no puede ser mayor que el saldo.'
          : creditTotal !== null && amount > creditTotal ? 'El saldo no puede ser mayor que el total del crédito.'
            : creditTotal !== null && disbursed !== null && disbursed > creditTotal ? 'El desembolso no puede ser mayor que el total del crédito.'
              : '';

  const save = async () => {
    if (amount === null) return;
    setSaving(true);
    try {
      const saved = await openingBalanceCorrectionService.save(customerId, { amount, overdueAmount: overdue, disbursedAmount: disbursed, creditTotal, dueDate: form.dueDate || null, reason: form.reason.trim() });
      toast.success(`Saldo de ${customerName} corregido. Pendiente: ${formatCurrencyAmount(saved.pendingAmount, saved.currency)}.`);
      onSaved();
      onClose();
    } catch (error) {
      toast.error(getApiErrorMessage(error, 'No se pudo corregir el saldo.'));
    } finally {
      setSaving(false);
    }
  };

  const field = (key: keyof Form, label: string, type = 'number') => (
    <label className="min-w-0 space-y-1 text-xs font-bold text-muted-foreground">{label}
      <Input type={type} min={type === 'number' ? 0 : undefined} step={type === 'number' ? '0.01' : undefined} value={form[key]} disabled={saving} onChange={(event) => setForm((current) => ({ ...current, [key]: event.target.value }))} className="min-w-0 max-w-full" />
    </label>
  );

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !saving) onClose(); }}>
      <DialogContent className="max-h-[92dvh] w-[calc(100vw-1rem)] max-w-lg overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="nh-section-title">Corregir saldo · {customerName}</DialogTitle>
          <DialogDescription>Corrige los datos cargados. Los abonos registrados no cambian y el saldo se vuelve a calcular.</DialogDescription>
        </DialogHeader>

        {!balance && <p className={`py-6 text-center text-sm ${loadError ? 'text-destructive' : 'text-muted-foreground'}`} role={loadError ? 'alert' : undefined}>{loadError || 'Cargando saldo…'}</p>}

        {balance && <>
          <div className="grid min-w-0 gap-3 sm:grid-cols-2">
            {field('disbursedAmount', 'Monto desembolsado')}
            {field('creditTotal', 'Total del crédito')}
            {field('amount', 'Deuda cargada (antes de abonos)')}
            {field('overdueAmount', 'Mora cargada')}
            {field('dueDate', 'Fecha de vencimiento', 'date')}
            {field('reason', 'Motivo de la corrección', 'text')}
          </div>
          <dl className="grid grid-cols-2 gap-2" aria-live="polite">
            <div className="rounded-xl border border-border/60 px-3 py-2"><dt className="text-[11px] font-semibold text-muted-foreground">Abonos aplicados</dt><dd className="text-base font-extrabold tabular-nums">{money(balance.appliedAmount)}</dd></div>
            <div className="rounded-xl border border-primary/30 bg-primary/5 px-3 py-2"><dt className="text-[11px] font-semibold text-muted-foreground">Saldo que quedará</dt><dd className="text-base font-extrabold tabular-nums">{pending === null || pending < 0 ? '—' : money(pending)}</dd><dd className="text-[11px] text-muted-foreground">Ahora: {money(balance.pendingAmount)}</dd></div>
          </dl>
          {problem && <p role="alert" className="text-sm text-destructive">{problem}</p>}
        </>}

        <DialogFooter className="flex-wrap">
          <Button type="button" variant="outline" onClick={onClose} disabled={saving}>Cancelar</Button>
          <Button type="button" onClick={() => void save()} disabled={!balance || saving || Boolean(problem) || !form.reason.trim()}>{saving ? 'Guardando…' : 'Guardar corrección'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
