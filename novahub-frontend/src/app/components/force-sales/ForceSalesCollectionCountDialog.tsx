import { useMemo, useState } from 'react';
import { Minus, Plus, Trash2 } from 'lucide-react';
import { collectionCountTotals, type CollectionCount, type CollectionEntry } from '../../utils/collectionCount';
import { formatCurrencyAmount } from '../../utils/currency';
import { paymentMethodLabel } from '../../utils/paymentMethods';
import { NIO_BILLS, NIO_COINS, USD_BILLS, USD_COINS } from '../ventas/caja/DenominationCounter';
import { Button } from '../ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../ui/dialog';
import { Input } from '../ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../ui/tabs';

const money = (value: number, currency = 'NIO') => formatCurrencyAmount(value, currency);

// Una denominación que ya es billete no se repite como moneda.
const denominations = (bills: number[], coins: number[]) => [...bills, ...coins.filter((value) => !bills.includes(value))];
const LOCAL_DENOMINATIONS = denominations(NIO_BILLS, NIO_COINS);
const DOLLAR_DENOMINATIONS = denominations(USD_BILLS, USD_COINS);

/** Conteo compacto: denominación, cantidad y total por línea, como en el formato impreso. */
function CashCount({ title, symbol, values, quantities, total, currency, readOnly, onChange }: {
  title: string;
  symbol: string;
  values: number[];
  quantities: Record<string, number>;
  total: number;
  currency: string;
  readOnly: boolean;
  onChange: (value: number, quantity: number) => void;
}) {
  return (
    <div className="min-w-0 rounded-xl border border-border/60">
      <div className="flex items-center justify-between gap-2 border-b border-border/60 px-3 py-2">
        <p className="text-sm font-bold">{title}</p>
        <p className="text-sm font-extrabold tabular-nums">{money(total, currency)}</p>
      </div>
      <ul className="divide-y divide-border/40">
        {values.map((value) => {
          const quantity = quantities[value] || 0;
          const name = `${symbol}${value}`;
          return (
            <li key={value} className="grid grid-cols-[4.5rem_auto_minmax(0,1fr)] items-center gap-2 px-3 py-1">
              <span className="font-mono text-xs text-muted-foreground">{name}</span>
              <div className="flex items-center gap-1">
                <Button type="button" variant="outline" size="icon" className="size-8 shrink-0" disabled={readOnly || !quantity} aria-label={`Quitar uno de ${name}`} onClick={() => onChange(value, quantity - 1)}><Minus className="size-3.5" /></Button>
                <Input type="number" min={0} step={1} inputMode="numeric" value={quantity || ''} disabled={readOnly} placeholder="0" aria-label={`Cantidad de ${name}`} className="h-8 w-16 px-1 text-center tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none" onChange={(event) => onChange(value, Math.max(0, Math.floor(Number(event.target.value) || 0)))} />
                <Button type="button" variant="outline" size="icon" className="size-8 shrink-0" disabled={readOnly} aria-label={`Agregar uno de ${name}`} onClick={() => onChange(value, quantity + 1)}><Plus className="size-3.5" /></Button>
              </div>
              <span className={`truncate text-right text-sm tabular-nums ${quantity ? 'font-semibold' : 'text-muted-foreground/60'}`}>{money(value * quantity, currency)}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function EntryList({ title, placeholder, entries, readOnly, onChange }: {
  title: string;
  placeholder: string;
  entries: CollectionEntry[];
  readOnly: boolean;
  onChange: (entries: CollectionEntry[]) => void;
}) {
  const update = (id: string, patch: Partial<CollectionEntry>) => onChange(entries.map((entry) => entry.id === id ? { ...entry, ...patch } : entry));
  return (
    <div className="min-w-0 space-y-2 rounded-xl border border-border/60 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-bold">{title}</p>
        {!readOnly && <Button type="button" variant="outline" size="sm" onClick={() => onChange([...entries, { id: crypto.randomUUID(), description: '', amount: 0 }])}><Plus className="mr-1.5 size-4" />Agregar</Button>}
      </div>
      {!entries.length && <p className="py-3 text-center text-sm text-muted-foreground">Sin registros.</p>}
      {entries.map((entry) => (
        <div key={entry.id} className="flex min-w-0 flex-col gap-2 sm:flex-row">
          <Input value={entry.description} disabled={readOnly} placeholder={placeholder} aria-label={`Detalle de ${title}`} className="min-w-0 flex-1" onChange={(event) => update(entry.id, { description: event.target.value })} />
          <div className="flex gap-2">
            <Input type="number" min={0} step="0.01" value={entry.amount || ''} disabled={readOnly} placeholder="Monto C$" aria-label={`Monto de ${title}`} className="min-w-0 sm:w-40" onChange={(event) => update(entry.id, { amount: Math.max(0, Number(event.target.value) || 0) })} />
            {!readOnly && <Button type="button" variant="ghost" size="icon" aria-label={`Quitar de ${title}`} onClick={() => onChange(entries.filter((item) => item.id !== entry.id))}><Trash2 className="size-4" /></Button>}
          </div>
        </div>
      ))}
    </div>
  );
}

export function ForceSalesCollectionCountDialog({ count, saving, onClose, onSave }: {
  count: CollectionCount;
  saving: boolean;
  onClose: () => void;
  onSave: (count: CollectionCount) => void;
}) {
  const [draft, setDraft] = useState(count);
  const readOnly = count.status === 'FINISHED';
  const totals = useMemo(() => collectionCountTotals(draft), [draft]);
  const setQuantity = (field: 'cashLocal' | 'cashDollar') => (value: number, quantity: number) => {
    if (readOnly) return;
    setDraft((current) => ({ ...current, [field]: { ...current[field], [value]: quantity } }));
  };

  const summary: Array<[string, string]> = [
    ['Total recibos', money(totals.receipts)],
    ['Total córdobas', money(totals.cashLocal)],
    ['Total dólares', money(totals.cashDollar, 'USD')],
    ['Total efectivo', money(totals.cash)],
    ['Depósitos', money(totals.deposits)],
    ['Desembolsos', money(totals.disbursements)],
    ['Otros egresos', money(totals.otherExpenses)],
  ];

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-h-[92dvh] w-[calc(100vw-1rem)] max-w-5xl overflow-y-auto sm:max-w-5xl">
        <DialogHeader>
          <DialogTitle className="nh-section-title">{draft.code ? `Arqueo ${draft.code}` : 'Nuevo arqueo'} · {draft.manager}</DialogTitle>
          <DialogDescription>Cobros del {draft.date.split('-').reverse().join('/')} · Tipo de cambio {money(draft.exchangeRate)}{readOnly ? ' · Finalizado' : ''}</DialogDescription>
        </DialogHeader>

        <div className="grid min-w-0 grid-cols-2 gap-2 sm:grid-cols-4">
          {summary.map(([label, value]) => (
            <div key={label} className="min-w-0 rounded-xl border border-border/60 bg-card px-3 py-1.5">
              <p className="text-[11px] font-semibold text-muted-foreground">{label}</p>
              <p className="truncate text-base font-extrabold tabular-nums">{value}</p>
            </div>
          ))}
          <div className={`min-w-0 rounded-xl border px-3 py-1.5 ${totals.difference === 0 ? 'border-emerald-500/40 bg-emerald-500/10' : 'border-destructive/40 bg-destructive/10'}`} aria-live="polite">
            <p className="text-[11px] font-semibold text-muted-foreground">Diferencia</p>
            <p className={`truncate text-base font-extrabold tabular-nums ${totals.difference === 0 ? 'text-emerald-700 dark:text-emerald-300' : 'text-destructive'}`}>{money(totals.difference)}</p>
          </div>
        </div>

        <Tabs defaultValue="receipts" className="min-w-0">
          <TabsList className="max-w-full justify-start overflow-x-auto">
            <TabsTrigger value="receipts">Recibos ({draft.receipts.length})</TabsTrigger>
            <TabsTrigger value="cash">Efectivo</TabsTrigger>
            <TabsTrigger value="deposits">Depósitos</TabsTrigger>
            <TabsTrigger value="expenses">Desembolsos y egresos</TabsTrigger>
          </TabsList>
          <TabsContent value="receipts" className="min-w-0">
            <div className="max-h-72 overflow-auto rounded-xl border border-border/60">
              <Table>
                <TableHeader><TableRow><TableHead>Recibo</TableHead><TableHead>Cliente</TableHead><TableHead className="text-right">Abono</TableHead><TableHead>Método de pago</TableHead></TableRow></TableHeader>
                <TableBody>
                  {draft.receipts.map((receipt) => (
                    <TableRow key={receipt.id}>
                      <TableCell className="whitespace-nowrap font-mono text-xs">{receipt.number}</TableCell>
                      <TableCell>{receipt.customerName}</TableCell>
                      <TableCell className="whitespace-nowrap text-right tabular-nums">{money(receipt.amount, receipt.currency)}</TableCell>
                      <TableCell>{paymentMethodLabel(receipt.method)}</TableCell>
                    </TableRow>
                  ))}
                  {!draft.receipts.length && <TableRow><TableCell colSpan={4} className="py-6 text-center text-muted-foreground">Esta ruta no tiene pagos registrados en la fecha.</TableCell></TableRow>}
                </TableBody>
              </Table>
            </div>
          </TabsContent>
          <TabsContent value="cash" className="min-w-0">
            <div className="grid min-w-0 grid-cols-1 items-start gap-3 md:grid-cols-2">
              <CashCount title="Córdobas" symbol="C$" currency="NIO" values={LOCAL_DENOMINATIONS} quantities={draft.cashLocal} total={totals.cashLocal} readOnly={readOnly} onChange={setQuantity('cashLocal')} />
              <CashCount title="Dólares" symbol="$" currency="USD" values={DOLLAR_DENOMINATIONS} quantities={draft.cashDollar} total={totals.cashDollar} readOnly={readOnly} onChange={setQuantity('cashDollar')} />
            </div>
          </TabsContent>
          <TabsContent value="deposits" className="min-w-0">
            <EntryList title="Depósitos" placeholder="Banco, referencia o cliente" entries={draft.deposits} readOnly={readOnly} onChange={(deposits) => setDraft((current) => ({ ...current, deposits }))} />
          </TabsContent>
          <TabsContent value="expenses" className="min-w-0 space-y-3">
            <EntryList title="Desembolsos" placeholder="Escriba el desembolso" entries={draft.disbursements} readOnly={readOnly} onChange={(disbursements) => setDraft((current) => ({ ...current, disbursements }))} />
            <EntryList title="Otros egresos" placeholder="Motivo del gasto" entries={draft.otherExpenses} readOnly={readOnly} onChange={(otherExpenses) => setDraft((current) => ({ ...current, otherExpenses }))} />
          </TabsContent>
        </Tabs>

        <DialogFooter className="flex-wrap">
          <Button type="button" variant="outline" onClick={onClose}>{readOnly ? 'Cerrar' : 'Cancelar'}</Button>
          {!readOnly && <Button type="button" variant="outline" disabled={saving} onClick={() => onSave(draft)}>Guardar y continuar luego</Button>}
          {!readOnly && <Button type="button" disabled={saving} onClick={() => onSave({ ...draft, status: 'FINISHED' })}>Finalizar arqueo</Button>}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
