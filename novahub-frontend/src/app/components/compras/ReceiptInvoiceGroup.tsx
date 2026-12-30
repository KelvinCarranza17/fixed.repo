import { useEffect, useState } from 'react';
import { Banknote, Link2, Paperclip, X } from 'lucide-react';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { Badge } from '../ui/badge';
import { usePurchaseReference } from '../../hooks/usePurchaseReference';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../ui/dialog';
import { BankAccountSelect } from '../ui/BankAccountSelect';
import { toast } from '@/app/services/toast';
import { purchaseReceiptsService, supplierInvoicesService, type SupplierInvoiceGroup } from '../../services/compras.service';
import { storageService } from '../../services/storage.service';
import { useSingleFlight } from '../../hooks/useSingleFlight';
import { getCurrencyDecimalPlaces, getCurrencySymbol } from '../../utils/currency';
import { hasPaymentReferenceField, isBankPaymentMethod, requiresPaymentReference } from '../../utils/paymentMethods';
import type { PaymentMethod } from '../../types';

const MAX_FILE_SIZE = 10 * 1024 * 1024;
const PAYMENT_METHODS = [
  { label: 'Efectivo', value: 'CASH' },
  { label: 'Tarjeta', value: 'CARD' },
  { label: 'Transferencia bancaria', value: 'TRANSFER' },
  { label: 'Cheque', value: 'CHECK' },
];

const toCurrency = (value: unknown): 'NIO' | 'USD' => (String(value || '').toUpperCase() === 'USD' ? 'USD' : 'NIO');
const money = (value: number, currency: unknown) => `${getCurrencySymbol(toCurrency(currency))} ${Number(value || 0).toLocaleString('en-US', { minimumFractionDigits: getCurrencyDecimalPlaces(), maximumFractionDigits: getCurrencyDecimalPlaces() })}`;
const errorMessage = (error: any, fallback: string) => error?.response?.data?.message || error?.message || fallback;

async function uploadEvidence(files: File[], folder: string, allowOffice: boolean) {
  const uploaded: Array<{ fileName: string; fileType: string; fileSize: number; fileUrl: string }> = [];
  for (const file of files) {
    const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
    const isOffice = allowOffice && /\.(docx?|xlsx?)$/i.test(file.name);
    if (!file.type.startsWith('image/') && !isPdf && !isOffice) throw new Error(`"${file.name}" no es un archivo compatible.`);
    if (file.size > MAX_FILE_SIZE) throw new Error(`"${file.name}" supera el límite de 10 MB.`);
    const stored = await storageService.uploadFile('purchase-evidence', file, { folder });
    uploaded.push({ fileName: file.name, fileType: file.type || (isPdf ? 'application/pdf' : 'application/octet-stream'), fileSize: file.size, fileUrl: stored.uri });
  }
  return uploaded;
}

const receiptCurrency = (receipt: any) => toCurrency(receipt.currency || receipt.purchaseOrder?.currency);
const receiptTotal = (receipt: any) => Number(receipt.total || 0);

/** Recepciones marcadas; siguen visibles aunque la búsqueda o la página cambien. */
export function ReceiptSelectionBar({ receipts, canLink, canCancel, onRemove, onClear, onLink, onCancel }: {
  receipts: any[];
  canLink: boolean;
  canCancel: boolean;
  onRemove: (id: string) => void;
  onClear: () => void;
  onLink: () => void;
  onCancel: () => void;
}) {
  if (receipts.length === 0) return null;
  const total = receipts.reduce((sum, receipt) => sum + receiptTotal(receipt), 0);
  return (
    <section aria-label="Recepciones seleccionadas" className="min-w-0 space-y-3 rounded-2xl border border-primary/25 bg-primary/5 p-3">
      <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
        <p className="min-w-0 break-words text-xs font-black uppercase tracking-widest text-primary">
          {receipts.length} seleccionada{receipts.length === 1 ? '' : 's'} · {receipts[0].supplier?.name || 'Sin proveedor'}
          {canLink && <> · {money(total, receiptCurrency(receipts[0]))}</>}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          {canLink && <Button type="button" size="sm" className="rounded-xl" onClick={onLink}><Link2 className="mr-2 size-4" />Vincular factura</Button>}
          {canCancel && <Button type="button" size="sm" variant="destructive" className="rounded-xl" onClick={onCancel}>Cancelar recepciones</Button>}
          <Button type="button" size="sm" variant="ghost" className="rounded-xl" onClick={onClear}>Quitar selección</Button>
        </div>
      </div>
      <ul className="flex max-h-32 flex-wrap gap-2 overflow-y-auto">
        {receipts.map((receipt) => (
          <li key={receipt.id} className="flex min-w-0 max-w-full items-center gap-1 rounded-lg border border-border bg-card py-1 pl-2 pr-1 text-[11px]">
            <span className="min-w-0 break-words">
              <b className="font-mono">{receipt.number}</b> · {receipt.purchaseOrder?.number || 'Sin orden'}
              {receipt.purchaseOrder?.supplierOrderCode ? ` · Pedido ${receipt.purchaseOrder.supplierOrderCode}` : ''} · {receipt.supplier?.name || 'Sin proveedor'}
            </span>
            <button type="button" className="shrink-0 rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-primary" aria-label={`Quitar ${receipt.number} de la selección`} onClick={() => onRemove(String(receipt.id))}><X className="size-3.5" /></button>
          </li>
        ))}
      </ul>
      {canLink && receipts.length < 2 && <p className="text-[11px] text-muted-foreground">Puedes vincular la factura solo a esta, o marcar otras del mismo proveedor para compartirla.</p>}
    </section>
  );
}

export function LinkInvoiceDialog({ receipts, onClose, onSaved }: { receipts: any[]; onClose: () => void; onSaved: () => void }) {
  const guard = useSingleFlight();
  const { reference } = usePurchaseReference();
  const [number, setNumber] = useState('');
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [dueDate, setDueDate] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [saving, setSaving] = useState(false);

  const save = guard('linkInvoice', async () => {
    if (!number.trim()) return toast.error('Ingresa el número de factura del proveedor.');
    if (files.length === 0) return toast.error('Selecciona al menos una imagen o PDF de la factura.');
    setSaving(true);
    const toastId = toast.loading('Vinculando factura...');
    try {
      const attachments = await uploadEvidence(files, `recepciones/${receipts[0].id}`, false);
      await purchaseReceiptsService.registerInvoiceGroup({ receiptIds: receipts.map((receipt) => String(receipt.id)), number: number.trim(), date: date || undefined, dueDate: dueDate || undefined, attachments });
      toast.success(`Factura ${number.trim()} vinculada a ${receipts.length === 1 ? receipts[0].number : `${receipts.length} recepciones`}. Ya puedes pagarla.`, { id: toastId });
      onSaved();
    } catch (error: any) {
      toast.error(errorMessage(error, 'No se pudo vincular la factura.'), { id: toastId });
    } finally {
      setSaving(false);
    }
  });

  return (
    <Dialog open onOpenChange={(next) => { if (!next && !saving) onClose(); }}>
      <DialogContent className="max-h-[92vh] w-[calc(100vw-1rem)] !max-w-xl overflow-y-auto rounded-3xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 nh-module-title"><Link2 className="size-5 text-primary" />Vincular factura</DialogTitle>
          <DialogDescription>{receipts.length === 1 ? `Factura de ${receipts[0]?.number} de ${receipts[0]?.supplier?.name || 'este proveedor'}.` : `Un solo número de factura para ${receipts.length} recepciones de ${receipts[0]?.supplier?.name || 'este proveedor'}. Se pagarán juntas.`}</DialogDescription>
        </DialogHeader>
        <ul className="max-h-40 space-y-1 overflow-y-auto rounded-2xl border border-border bg-muted/10 p-3 text-xs">
          {receipts.map((receipt) => (
            <li key={receipt.id} className="flex justify-between gap-3"><span className="min-w-0 break-words">{reference(receipt.purchaseOrder?.supplierOrderCode, receipt.number)} · {receipt.purchaseOrder?.number || 'Sin orden'}</span><span className="shrink-0 font-bold tabular-nums">{money(receiptTotal(receipt), receiptCurrency(receipt))}</span></li>
          ))}
          <li className="flex justify-between gap-3 border-t border-border pt-2 font-black text-primary"><span>Total factura</span><span className="tabular-nums">{receipts[0] ? money(receipts.reduce((sum, receipt) => sum + receiptTotal(receipt), 0), receiptCurrency(receipts[0])) : ''}</span></li>
        </ul>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2"><Label htmlFor="group-invoice-number" required>Número de factura</Label><Input id="group-invoice-number" value={number} onChange={(event) => setNumber(event.target.value)} disabled={saving} className="font-mono" /></div>
          <div><Label htmlFor="group-invoice-date">Fecha factura</Label><Input id="group-invoice-date" type="date" value={date} onChange={(event) => setDate(event.target.value)} disabled={saving} /></div>
          <div><Label htmlFor="group-invoice-due">Vencimiento</Label><Input id="group-invoice-due" type="date" value={dueDate} onChange={(event) => setDueDate(event.target.value)} disabled={saving} /><p className="mt-1 text-[10px] text-muted-foreground">Vacío usa el plazo del proveedor.</p></div>
          <div className="sm:col-span-2">
            <Label htmlFor="group-invoice-files" required>Evidencia de factura</Label>
            <Input id="group-invoice-files" type="file" multiple accept="application/pdf,image/*,.pdf" onChange={(event) => setFiles(Array.from(event.target.files || []))} disabled={saving} />
            {files.length > 0 && <p className="mt-1 flex items-center gap-1 break-words text-[10px] font-bold text-primary"><Paperclip className="size-3 shrink-0" />{files.map((file) => file.name).join(', ')}</p>}
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={saving} className="rounded-xl">Cancelar</Button>
          <Button onClick={() => void save()} disabled={saving} className="rounded-xl">{saving ? 'Vinculando...' : 'Vincular factura'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function PayInvoiceGroupDialog({ groupId, onClose, onSaved, accountingConnectionEnabled, financeConnectionEnabled }: { groupId: string; onClose: () => void; onSaved: () => void; accountingConnectionEnabled: boolean; financeConnectionEnabled: boolean }) {
  const guard = useSingleFlight();
  const { reference: purchaseLabel } = usePurchaseReference();
  const [group, setGroup] = useState<SupplierInvoiceGroup | null>(null);
  const [method, setMethod] = useState<PaymentMethod>('CASH');
  const [bankAccountId, setBankAccountId] = useState<string | undefined>();
  const [reference, setReference] = useState('');
  const [notes, setNotes] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    purchaseReceiptsService.getInvoiceGroup(groupId)
      .then((result) => { if (active) setGroup(result); })
      .catch((error: any) => { if (active) { toast.error(errorMessage(error, 'No se pudo consultar la factura.')); onClose(); } });
    return () => { active = false; };
  }, [groupId]);

  const balance = (group?.invoices || []).reduce((sum, invoice) => sum + Number(invoice.balance || 0), 0);
  const usesBank = isBankPaymentMethod(method, true) && (accountingConnectionEnabled || financeConnectionEnabled);

  const pay = guard('payInvoiceGroup', async () => {
    if (!group) return;
    if (requiresPaymentReference(method) && !reference.trim()) return toast.error('Ingresa la referencia del pago.');
    if (accountingConnectionEnabled && isBankPaymentMethod(method, true) && !bankAccountId) return toast.error('Selecciona el banco del pago.');
    if (files.length === 0) return toast.error('Adjunte al menos una evidencia del pago.');
    setSaving(true);
    const toastId = toast.loading('Registrando el pago de la factura...');
    try {
      await purchaseReceiptsService.payInvoiceGroup(groupId, { method, bankAccountId: usesBank ? bankAccountId : undefined, reference: hasPaymentReferenceField(method) ? reference.trim() : undefined, date: new Date().toISOString(), notes: notes.trim() || undefined });
      let evidenceError = '';
      try {
        const evidence = await uploadEvidence(files, `pagos/${groupId}`, true);
        for (const invoice of group.invoices) {
          for (const file of evidence) await supplierInvoicesService.addAttachment(invoice.id, { ...file, fileName: `Pago-${reference.trim() || 'EFECTIVO'}-${file.fileName}` });
        }
      } catch (error: any) {
        evidenceError = errorMessage(error, 'no se pudieron adjuntar todas las evidencias');
      }
      toast.success(`Factura ${group.number} pagada.`, { id: toastId });
      if (evidenceError) toast.error(`El pago quedó registrado, pero ${evidenceError.toLowerCase()}`);
      onSaved();
    } catch (error: any) {
      toast.error(errorMessage(error, 'No se pudo registrar el pago.'), { id: toastId });
    } finally {
      setSaving(false);
    }
  });

  return (
    <Dialog open onOpenChange={(next) => { if (!next && !saving) onClose(); }}>
      <DialogContent className="max-h-[92vh] w-[calc(100vw-1rem)] !max-w-xl overflow-y-auto rounded-3xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 nh-module-title"><Banknote className="size-5 text-primary" />Pagar factura {group?.number || ''}</DialogTitle>
          <DialogDescription>Un solo pago liquida todas las recepciones de esta factura.</DialogDescription>
        </DialogHeader>
        {!group ? <p role="status" className="py-6 text-center text-xs text-muted-foreground">Consultando factura...</p> : (
          <>
            <ul className="max-h-40 space-y-1 overflow-y-auto rounded-2xl border border-border bg-muted/10 p-3 text-xs">
              {group.invoices.map((invoice) => (
                <li key={invoice.id} className="flex items-center justify-between gap-3">
                  <span className="min-w-0 break-words">{purchaseLabel(invoice.purchaseOrder?.supplierOrderCode, invoice.purchaseReceipt?.number) || 'Recepción'} · {invoice.purchaseOrder?.number || 'Sin orden'}</span>
                  <span className="flex shrink-0 items-center gap-2 font-bold tabular-nums">{Number(invoice.balance) <= 0.01 && <Badge variant="outline">Pagada</Badge>}{money(Number(invoice.balance), group.currency)}</span>
                </li>
              ))}
              <li className="flex justify-between gap-3 border-t border-border pt-2 font-black text-primary"><span>Total a pagar · {group.supplier?.name}</span><span className="tabular-nums">{money(balance, group.currency)}</span></li>
            </ul>
            <div className="space-y-3">
              <div>
                <Label htmlFor="group-pay-method">Método</Label>
                <Select value={method} onValueChange={(value) => { setMethod(value as PaymentMethod); setBankAccountId(undefined); setReference(''); }} disabled={saving}>
                  <SelectTrigger id="group-pay-method" className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>{PAYMENT_METHODS.map((option) => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              {usesBank && <BankAccountSelect currency={toCurrency(group.currency)} value={bankAccountId} onChange={setBankAccountId} label={accountingConnectionEnabled ? 'Banco del pago' : 'Banco opcional para el movimiento financiero'} required={accountingConnectionEnabled} />}
              {hasPaymentReferenceField(method) && <div><Label htmlFor="group-pay-reference" required={requiresPaymentReference(method)}>Referencia</Label><Input id="group-pay-reference" value={reference} onChange={(event) => setReference(event.target.value)} disabled={saving} className="font-mono" /></div>}
              <div>
                <Label htmlFor="group-pay-files" required>Evidencias del pago</Label>
                <Input id="group-pay-files" type="file" multiple accept="application/pdf,image/*,.pdf,.doc,.docx,.xls,.xlsx" onChange={(event) => setFiles(Array.from(event.target.files || []))} disabled={saving} />
              </div>
              <div><Label htmlFor="group-pay-notes">Notas</Label><Input id="group-pay-notes" value={notes} onChange={(event) => setNotes(event.target.value)} disabled={saving} /></div>
            </div>
          </>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={saving} className="rounded-xl">Cancelar</Button>
          <Button onClick={() => void pay()} disabled={saving || !group || balance <= 0.01} className="rounded-xl">{saving ? 'Registrando...' : 'Confirmar pago'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
