import { useMemo, useState } from 'react';
import { ArrowLeft, Ban, Loader2, Pencil, Plus, Printer, Save, Send, Trash2 } from 'lucide-react';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { Badge } from '../ui/badge';
import { Card, CardContent } from '../ui/card';
import { Combobox } from '../ui/Combobox';
import { DateField } from '../ui/DateField';
import { CurrencySelector } from '../ui/CurrencySelector';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { RequiredReasonField } from '../ui/RequiredReasonField';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../ui/dialog';
import { toast } from '@/app/services/toast';
import { contabilidadService, type CostCenter } from '../../services/contabilidad.service';
import { beginNotificationAction, completeNotificationAction, failNotificationAction } from '../../services/notification-action-coordinator';
import { useAuth } from '../../contexts/AuthContext';
import { useCurrency, type Currency } from '../../contexts/CurrencyContext';
import { accountingList, useAccountingQuery } from '../../hooks/useAccountingQuery';
import type { ChartAccount } from '../../types/accounting';
import { formatCurrencyAmount } from '../../utils/currency';
import { formatDateOnly, todayIso } from '../../utils/dateFormat';
import { accountingDescriptionLabel } from '../../utils/accountingLabels';
import { generateJournalVoucherPDF } from '../../utils/pdfGenerator';
import { CostCenterSelect } from './CostCenterSelect';
import { JournalCorrectionDialog } from './JournalCorrectionDialog';
import { journalStatusBadge, journalStatusText, periodLabel } from './asientosManuales';

interface Line {
  key: string;
  accountId: string;
  costCenterId: string;
  description: string;
  debit: string;
  credit: string;
}

interface Props {
  journal: any | null;
  onBack: () => void;
  /** Se llama tras cualquier cambio guardado, con el id que debe quedar abierto (null = volver a la lista). */
  onChanged: (journalId: string | null) => void;
}

const amount = (value: string | number | null | undefined) => {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
};

const emptyLine = (): Line => ({ key: crypto.randomUUID(), accountId: '', costCenterId: '', description: '', debit: '', credit: '' });

// El servidor no conserva el orden de digitación: se muestran los débitos primero.
const debitsFirst = (lines: any[] = []) => [...lines].sort((a, b) => Number(amount(b.debit) > 0) - Number(amount(a.debit) > 0));

function flattenAccounts(accounts: any[], result = new Map<string, any>()) {
  for (const account of accounts) {
    if (!result.has(account.id)) result.set(account.id, account);
    if (account.children?.length) flattenAccounts(account.children, result);
  }
  return result;
}

export function AsientoManualEditor({ journal, onBack, onChanged }: Props) {
  const { user, canPerform } = useAuth();
  const { baseCurrency, exchangeRate } = useCurrency();

  const status = String(journal?.status || 'DRAFT').toUpperCase();
  const isNew = !journal;
  const isDraft = status === 'DRAFT';
  const canEdit = isNew
    ? canPerform('ACCOUNTING_JOURNAL', 'create')
    : isDraft && canPerform('ACCOUNTING_JOURNAL', 'edit') && journal.referenceType === 'MANUAL_ADJUSTMENT';

  const sourceCurrency: Currency = (journal?.sourceCurrency || baseCurrency) === 'USD' ? 'USD' : 'NIO';
  const isForeign = Boolean(journal?.sourceCurrency) && journal.sourceCurrency !== (journal.baseCurrency || baseCurrency);

  const [date, setDate] = useState<string>(() => journal ? String(journal.date).slice(0, 10) : todayIso(user?.clientTenant?.timeZone));
  const [currency, setCurrency] = useState<Currency>(sourceCurrency);
  const [reference, setReference] = useState<string>(journal?.manualReference || '');
  const [concept, setConcept] = useState<string>(journal ? accountingDescriptionLabel(journal.description) : '');
  const [lines, setLines] = useState<Line[]>(() => debitsFirst(journal?.lines).map((line: any) => {
    // Un borrador en moneda extranjera se edita con los importes tal como se digitaron.
    const debit = amount(isForeign && canEdit ? line.sourceDebit : line.debit);
    const credit = amount(isForeign && canEdit ? line.sourceCredit : line.credit);
    return {
      key: line.id, accountId: line.accountId, costCenterId: line.costCenterId || '', description: line.description || '',
      debit: debit > 0 ? String(debit) : '', credit: credit > 0 ? String(credit) : '',
    };
  }));
  const [editingLine, setEditingLine] = useState<Line | null>(null);
  const [busy, setBusy] = useState<'save' | 'post' | 'print' | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [voidOpen, setVoidOpen] = useState(false);
  const [voidReason, setVoidReason] = useState('');
  const [voidAttempted, setVoidAttempted] = useState(false);
  const [voiding, setVoiding] = useState(false);
  const [correcting, setCorrecting] = useState(false);

  // El asiento pertenece a la sucursal en la que se está trabajando.
  const branchName = (journal?.branchLinks || []).map((link: any) => link.branch?.name).filter(Boolean).join(', ')
    || user?.clientTenant?.name || user?.tenantName || '—';

  const accountsQuery = useAccountingQuery<ChartAccount[]>(['accounts'], async (signal) => accountingList(await contabilidadService.getChartOfAccounts(false, signal)) as ChartAccount[]);
  const centersQuery = useAccountingQuery<CostCenter[]>(['cost-centers'], async () => contabilidadService.getCostCenters(), { staleTime: 0 });
  const accounts = useMemo(() => flattenAccounts((accountsQuery.data || []) as any[]), [accountsQuery.data]);
  const accountOptions = useMemo(() => {
    const parents = new Set([...accounts.values()].map((account) => account.parentId).filter(Boolean));
    return [...accounts.values()]
      .filter((account) => account.isActive && account.allowManualEntry !== false && account.acceptsPostings !== false
        && !parents.has(account.id) && !account.children?.length && !['MAIN_GROUP', 'GROUP'].includes(account.subtype))
      .map((account) => ({ label: `${account.code} · ${account.name}`, value: account.id }));
  }, [accounts]);

  const centerName = (id: string) => (centersQuery.data || []).find((center) => center.id === id)?.name || '';
  const accountOf = (id: string) => accounts.get(id) || journal?.lines?.find((line: any) => line.accountId === id)?.account;

  const totalDebit = lines.reduce((sum, line) => sum + amount(line.debit), 0);
  const totalCredit = lines.reduce((sum, line) => sum + amount(line.credit), 0);
  const balanced = totalDebit > 0 && Math.abs(totalDebit - totalCredit) < 0.005;
  const shownCurrency = canEdit ? currency : journal?.baseCurrency || baseCurrency;
  const money = (value: number) => formatCurrencyAmount(value, shownCurrency);
  const complete = Boolean(date && concept.trim() && lines.length >= 2 && balanced);

  const payload = {
    date,
    description: concept.trim(),
    currency,
    manualReference: reference.trim(),
    lines: lines.map((line) => ({
      accountId: line.accountId,
      debit: amount(line.debit),
      credit: amount(line.credit),
      description: line.description.trim() || undefined,
      costCenterId: line.costCenterId || undefined,
    })),
  };
  // Reintentar el mismo contenido no debe crear un segundo borrador.
  const payloadKey = JSON.stringify(payload);
  const requestId = useMemo(() => ({ payloadKey, id: crypto.randomUUID() }), [payloadKey]).id;

  const save = async (post: boolean) => {
    if (!complete || busy) return;
    const token = beginNotificationAction();
    setBusy(post ? 'post' : 'save');
    let savedId: string | null = journal?.id || null;
    try {
      if (savedId) {
        await contabilidadService.updateJournal(savedId, payload);
      } else {
        const created = await contabilidadService.createManualJournal({ ...payload, requestId });
        savedId = created.id;
      }
      if (post && savedId) await contabilidadService.postJournal(savedId);
      toast.success(post ? 'Asiento contabilizado' : 'Borrador guardado');
      completeNotificationAction(token);
      onChanged(savedId);
    } catch (error: any) {
      toast.error(error?.message || 'No se pudo guardar el asiento.');
      failNotificationAction(token);
      // El borrador sí quedó guardado: se abre para no crear otro al reintentar.
      if (savedId) onChanged(savedId);
    } finally {
      setBusy(null);
    }
  };

  const remove = async () => {
    const token = beginNotificationAction();
    try {
      await contabilidadService.deleteJournal(journal.id);
      toast.success('Borrador eliminado');
      completeNotificationAction(token);
      onChanged(null);
      return true;
    } catch (error: any) {
      toast.error(error?.message || 'No se pudo eliminar el borrador.');
      failNotificationAction(token);
      return false;
    }
  };

  const voidJournal = async () => {
    if (!voidReason.trim()) { setVoidAttempted(true); return false; }
    const token = beginNotificationAction();
    setVoiding(true);
    try {
      await contabilidadService.voidJournal(journal.id, voidReason.trim());
      toast.success('Asiento anulado');
      completeNotificationAction(token);
      onChanged(journal.id);
      return true;
    } catch (error: any) {
      toast.error(error?.message || 'No se pudo anular el asiento.');
      failNotificationAction(token);
      return false;
    } finally {
      setVoiding(false);
    }
  };

  // Imprime lo guardado, en la moneda en la que se digitó.
  const print = async () => {
    setBusy('print');
    try {
      const printCurrency = journal.sourceCurrency || journal.baseCurrency || baseCurrency;
      const format = (value: number) => formatCurrencyAmount(value, printCurrency);
      const rows = debitsFirst(journal.lines).map((line: any) => ({
        debit: amount(isForeign ? line.sourceDebit ?? line.debit : line.debit),
        credit: amount(isForeign ? line.sourceCredit ?? line.credit : line.credit),
        account: line.account?.code || '',
        costCenter: line.costCenter?.name || '',
        description: line.description || line.account?.name || '',
      }));
      await generateJournalVoucherPDF({
        number: journal.number,
        date: formatDateOnly(journal.date) || '—',
        period: periodLabel(journal.date),
        branch: branchName,
        reference: journal.manualReference || '—',
        concept: accountingDescriptionLabel(journal.description),
        status: journalStatusText(journal.status),
        lines: rows.map((row: any) => ({ ...row, debit: format(row.debit), credit: format(row.credit) })),
        totalDebit: format(rows.reduce((sum: number, row: any) => sum + row.debit, 0)),
        totalCredit: format(rows.reduce((sum: number, row: any) => sum + row.credit, 0)),
        preparedBy: journal.createdBy?.name || '',
        tenantName: user?.sessionBranding?.name || user?.clientTenant?.name || user?.tenantName || 'NovaHub',
        tenantLogo: user?.sessionBranding?.logo || user?.clientTenant?.logo || undefined,
      });
    } catch (error: any) {
      toast.error(error?.message || 'No se pudo generar el comprobante.');
    } finally {
      setBusy(null);
    }
  };

  const saveLine = () => {
    if (!editingLine) return;
    setLines((current) => current.some((line) => line.key === editingLine.key)
      ? current.map((line) => line.key === editingLine.key ? editingLine : line)
      : [...current, editingLine]);
    setEditingLine(null);
  };

  const addLine = () => {
    const difference = Math.round((totalDebit - totalCredit) * 100) / 100;
    setEditingLine({
      ...emptyLine(),
      // Propone lo que falta para cuadrar.
      debit: difference < 0 ? String(-difference) : '',
      credit: difference > 0 ? String(difference) : '',
    });
  };

  const lineValid = Boolean(editingLine?.accountId) && (amount(editingLine?.debit) > 0) !== (amount(editingLine?.credit) > 0);

  return (
    <div className="min-w-0 space-y-4">
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={onBack} disabled={Boolean(busy)}><ArrowLeft className="mr-1 size-4" /> Regresar</Button>
          <h2 className="nh-module-title min-w-0 break-words">{isNew ? 'Nuevo asiento manual' : `Asiento ${journal.number}`}</h2>
          {!isNew && <Badge variant={journalStatusBadge(journal.status)}>{journalStatusText(journal.status)}</Badge>}
        </div>
        <div className="flex flex-wrap gap-2">
          {!isNew && <Button variant="outline" size="sm" onClick={() => { void print(); }} disabled={Boolean(busy)}>
            {busy === 'print' ? <Loader2 className="mr-1 size-4 animate-spin" /> : <Printer className="mr-1 size-4" />} Imprimir
          </Button>}
          {!isNew && isDraft && canPerform('ACCOUNTING_JOURNAL', 'delete') && (
            <Button variant="outline" size="sm" className="text-destructive" onClick={() => setConfirmDelete(true)} disabled={Boolean(busy)}><Trash2 className="mr-1 size-4" /> Eliminar</Button>
          )}
          {status === 'POSTED' && canPerform('ACCOUNTING_JOURNAL', 'void') && <>
            <Button variant="outline" size="sm" onClick={() => setCorrecting(true)}><Pencil className="mr-1 size-4" /> Corregir</Button>
            <Button variant="outline" size="sm" className="text-destructive" onClick={() => setVoidOpen(true)}><Ban className="mr-1 size-4" /> Anular</Button>
          </>}
          {canEdit && <Button variant="outline" size="sm" onClick={() => { void save(false); }} disabled={!complete || Boolean(busy)}>
            {busy === 'save' ? <Loader2 className="mr-1 size-4 animate-spin" /> : <Save className="mr-1 size-4" />} Guardar borrador
          </Button>}
          {isDraft && canPerform('ACCOUNTING_JOURNAL', 'post') && (canEdit ? (
            <Button size="sm" onClick={() => { void save(true); }} disabled={!complete || Boolean(busy)}>
              {busy === 'post' ? <Loader2 className="mr-1 size-4 animate-spin" /> : <Send className="mr-1 size-4" />} Contabilizar
            </Button>
          ) : null)}
        </div>
      </div>

      <Card className="rounded-2xl">
        <CardContent className="grid min-w-0 grid-cols-1 gap-4 p-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="min-w-0 space-y-1.5">
            <Label htmlFor="asiento-fecha">Fecha</Label>
            <DateField id="asiento-fecha" value={date} onChange={setDate} disabled={!canEdit} />
            <p className="text-xs text-muted-foreground">Período: {periodLabel(date)}</p>
          </div>
          <div className="min-w-0 space-y-1.5">
            <Label>Sucursal</Label>
            <p className="break-words text-sm font-semibold">{branchName}</p>
          </div>
          {canEdit ? (
            <CurrencySelector value={currency} onChange={setCurrency} baseCurrency={baseCurrency} exchangeRate={exchangeRate} label="Moneda" />
          ) : (
            <div className="space-y-1.5"><Label>Moneda</Label><p className="text-sm font-semibold">{journal?.sourceCurrency || journal?.baseCurrency || baseCurrency}</p></div>
          )}
          <div className="min-w-0 space-y-1.5">
            <Label>Monto</Label>
            <p className="rounded-md border border-border bg-muted/30 px-3 py-2 text-right text-sm font-semibold tabular-nums">{money(totalDebit)}</p>
          </div>
          <div className="min-w-0 space-y-1.5 sm:col-span-2 lg:col-span-4">
            <Label htmlFor="asiento-referencia">Referencia (opcional)</Label>
            <Input id="asiento-referencia" maxLength={150} value={reference} disabled={!canEdit} onChange={(event) => setReference(event.target.value)} />
          </div>
          <div className="min-w-0 space-y-1.5 sm:col-span-2 lg:col-span-4">
            <Label htmlFor="asiento-concepto">Concepto</Label>
            <Input id="asiento-concepto" maxLength={300} value={concept} disabled={!canEdit} onChange={(event) => setConcept(event.target.value)} />
          </div>
        </CardContent>
      </Card>

      {canEdit && <Button variant="outline" size="sm" onClick={addLine}><Plus className="mr-1 size-4" /> Agregar línea</Button>}

      <div className="min-w-0 overflow-hidden rounded-2xl border border-border bg-card">
        <div className="hidden grid-cols-[110px_minmax(0,1fr)_minmax(0,160px)_120px_120px_80px] gap-3 border-b border-border bg-muted/30 px-3 py-2 text-xs font-semibold uppercase text-muted-foreground xl:grid">
          <span>N° cuenta</span><span>Descripción</span><span>Centro de costo</span><span className="text-right">Debe</span><span className="text-right">Haber</span><span />
        </div>
        {lines.length === 0 && <p className="px-3 py-6 text-center text-sm text-muted-foreground">Sin líneas todavía.</p>}
        <div className="divide-y divide-border">
          {lines.map((line) => {
            const account = accountOf(line.accountId);
            return (
              <div key={line.key} className="grid min-w-0 grid-cols-2 gap-x-3 gap-y-1 px-3 py-3 text-sm xl:grid-cols-[110px_minmax(0,1fr)_minmax(0,160px)_120px_120px_80px] xl:items-center">
                <span className="break-all font-mono text-xs font-semibold" title={account?.name}>{account?.code || '—'}</span>
                <span className="col-span-2 row-start-2 min-w-0 break-words xl:col-span-1 xl:row-start-auto">{line.description || account?.name}</span>
                <span className="min-w-0 break-words text-right text-muted-foreground xl:text-left">{centerName(line.costCenterId) || '—'}</span>
                <span className="text-right tabular-nums"><span className="mr-1 text-xs text-muted-foreground xl:hidden">Debe</span>{money(amount(line.debit))}</span>
                <span className="text-right tabular-nums"><span className="mr-1 text-xs text-muted-foreground xl:hidden">Haber</span>{money(amount(line.credit))}</span>
                {canEdit && <span className="col-span-2 flex justify-end gap-1 xl:col-span-1">
                  <Button variant="ghost" size="icon" className="size-8" onClick={() => setEditingLine(line)} aria-label={`Editar línea ${account?.code || ''}`}><Pencil className="size-4" /></Button>
                  <Button variant="ghost" size="icon" className="size-8 text-destructive" onClick={() => setLines((current) => current.filter((item) => item.key !== line.key))} aria-label={`Quitar línea ${account?.code || ''}`}><Trash2 className="size-4" /></Button>
                </span>}
              </div>
            );
          })}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-muted/30 px-3 py-2 text-sm font-semibold tabular-nums">
          <span className={balanced ? 'text-emerald-600' : 'text-destructive'}>{balanced ? 'Cuadrado' : `Diferencia ${money(Math.abs(totalDebit - totalCredit))}`}</span>
          <span>Debe {money(totalDebit)} · Haber {money(totalCredit)}</span>
        </div>
      </div>

      <Dialog open={Boolean(editingLine)} onOpenChange={(open) => { if (!open) setEditingLine(null); }}>
        <DialogContent className="max-h-[92dvh] max-w-lg overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Detalle del asiento</DialogTitle>
            <DialogDescription>Cada línea lleva un importe en Debe o en Haber.</DialogDescription>
          </DialogHeader>
          {editingLine && (
            <form className="space-y-3" onSubmit={(event) => { event.preventDefault(); if (lineValid) saveLine(); }}>
              <div className="min-w-0 space-y-1.5">
                <Label>Cuenta</Label>
                <Combobox options={accountOptions} value={editingLine.accountId} onChange={(accountId) => setEditingLine({ ...editingLine, accountId })} placeholder="Selecciona una cuenta" searchPlaceholder="Buscar cuenta..." emptyMessage="No hay cuentas habilitadas para movimientos manuales" ariaLabel="Cuenta" />
              </div>
              <div className="space-y-1.5">
                <Label>Centro de costo (opcional)</Label>
                <CostCenterSelect value={editingLine.costCenterId} onChange={(costCenterId) => { setEditingLine((current) => current && { ...current, costCenterId }); void centersQuery.refetch(); }} canCreate={canPerform('ACCOUNTING_CONFIG', 'create')} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="linea-descripcion">Descripción</Label>
                <Input id="linea-descripcion" maxLength={200} value={editingLine.description} onChange={(event) => setEditingLine({ ...editingLine, description: event.target.value })} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="linea-debe">Debe ({currency})</Label>
                  <Input id="linea-debe" type="number" min="0" step="0.01" inputMode="decimal" currencyPrecision className="text-right tabular-nums" value={editingLine.debit} onChange={(event) => setEditingLine({ ...editingLine, debit: event.target.value, ...(amount(event.target.value) > 0 ? { credit: '' } : {}) })} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="linea-haber">Haber ({currency})</Label>
                  <Input id="linea-haber" type="number" min="0" step="0.01" inputMode="decimal" currencyPrecision className="text-right tabular-nums" value={editingLine.credit} onChange={(event) => setEditingLine({ ...editingLine, credit: event.target.value, ...(amount(event.target.value) > 0 ? { debit: '' } : {}) })} />
                </div>
              </div>
              <DialogFooter>
                <Button type="submit" disabled={!lineValid}>Guardar línea</Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      <ConfirmDialog open={confirmDelete} onOpenChange={setConfirmDelete} title="¿Eliminar asiento en borrador?" description="Se eliminarán el borrador y sus líneas." confirmLabel="Eliminar borrador" variant="destructive" onConfirm={remove} />
      <ConfirmDialog
        open={voidOpen}
        onOpenChange={(open) => { if (!voiding) { setVoidOpen(open); if (!open) { setVoidReason(''); setVoidAttempted(false); } } }}
        loading={voiding}
        title={`¿Anular asiento ${journal?.number || ''}?`}
        description="El asiento quedará anulado y se conservará en el historial."
        confirmLabel="Anular asiento"
        variant="destructive"
        onConfirm={voidJournal}
      >
        <RequiredReasonField id="asiento-motivo-anulacion" label="Motivo de anulación" value={voidReason} onChange={setVoidReason} attempted={voidAttempted} disabled={voiding} />
      </ConfirmDialog>
      {correcting && (
        <JournalCorrectionDialog
          journal={journal}
          accountOptions={accountOptions}
          onClose={() => setCorrecting(false)}
          onDone={() => { setCorrecting(false); onChanged(null); }}
        />
      )}
    </div>
  );
}
