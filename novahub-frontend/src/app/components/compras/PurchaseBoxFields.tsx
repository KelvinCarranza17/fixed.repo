import { useState, type ReactNode } from 'react';
import { CalendarDays } from 'lucide-react';
import { Calendar } from '../ui/calendar';
import { Input } from '../ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '../ui/popover';

/** Datos de la compra por caja que se guardan con la línea (mismo contrato que el backend). */
export interface PurchaseLineDetails {
  boxes: number;
  boxPrice: number;
  unitsPerBox: number;
  bonusQuantity: number;
  bonusUnit: 'units' | 'boxes';
  bonusUnits: number;
  discountPercent: number;
  lotNumber: string | null;
  expirationDate: string | null;
  salePrice: number | null;
  /** Solo en pantalla: la fecha escrita está incompleta o no existe. */
  expiryInvalid?: boolean;
}

/** Devuelve el problema que impide guardar los datos de compra de una línea, o null. */
export function purchaseDetailsProblem(details?: PurchaseLineDetails | null): string | null {
  if (!details) return null;
  if (details.expiryInvalid) return 'La fecha de vencimiento está incompleta o no es válida.';
  if (details.expirationDate && !details.lotNumber) return 'Indique el número de lote de la fecha de vencimiento.';
  if (details.bonusUnit === 'boxes' && details.bonusQuantity > 0 && !details.unitsPerBox) return 'Indique las unidades por caja para calcular las cajas bonificadas.';
  if (details.discountPercent > 100) return 'El descuento no puede superar el 100 %.';
  return null;
}

const toNumber = (value: string) => Math.max(0, Number(value) || 0);
const toText = (value?: number | null) => (value ? String(value) : '');
const isoToText = (iso?: string | null) => (iso ? iso.slice(0, 10).split('-').reverse().join('/') : '');
const dateToText = (date: Date) => `${String(date.getDate()).padStart(2, '0')}/${String(date.getMonth() + 1).padStart(2, '0')}/${date.getFullYear()}`;

/** DD/MM/AAAA → fecha, solo si existe en el calendario. */
function parseDate(text: string): Date | undefined {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text);
  if (!match) return undefined;
  const [day, month, year] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(year, month - 1, day, 12);
  return year >= 2000 && date.getDate() === day && date.getMonth() === month - 1 ? date : undefined;
}

function ExpiryField({ value, disabled, onChange }: { value: string; disabled?: boolean; onChange: (value: string) => void }) {
  const [open, setOpen] = useState(false);
  const date = parseDate(value);
  const format = (raw: string) => {
    const digits = raw.replace(/\D/g, '').slice(0, 8);
    return [digits.slice(0, 2), digits.slice(2, 4), digits.slice(4)].filter(Boolean).join('/');
  };
  const problem = value.length === 10 && !date
    ? 'Esa fecha no es válida.'
    : date && date.getTime() < new Date().setHours(0, 0, 0, 0) ? 'Este lote ya está vencido.' : '';

  return (
    <div className="min-w-0">
      <div className="flex min-w-0 gap-1">
        <Input type="text" inputMode="numeric" aria-label="Fecha de vencimiento" aria-invalid={Boolean(problem) || undefined} placeholder="DD/MM/AAAA" disabled={disabled} value={value} onChange={(e) => onChange(format(e.target.value))} className="h-8 min-w-0 flex-1 text-xs" />
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger asChild>
            <button type="button" disabled={disabled} aria-label="Abrir calendario de vencimiento" className="flex size-8 shrink-0 items-center justify-center rounded-md border border-input bg-background hover:bg-muted">
              <CalendarDays className="size-4" />
            </button>
          </PopoverTrigger>
          <PopoverContent align="end" className="w-auto p-0">
            <Calendar selected={date} onSelect={(picked) => { if (!picked) return; onChange(dateToText(picked)); setOpen(false); }} />
          </PopoverContent>
        </Popover>
      </div>
      {problem && <p className="mt-1 text-[11px] text-rose-500" role="alert">{problem}</p>}
    </div>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block min-w-0">
      <span className="mb-1 block text-[10px] text-foreground">{label}</span>
      {children}
    </label>
  );
}

type Props = {
  item: { quantity?: number; unitPrice?: number; taxRate?: number; purchaseDetails?: PurchaseLineDetails | null };
  salePrice: number;
  currency: string;
  disabled?: boolean;
  onChange: (details: PurchaseLineDetails, totals: { quantity: number; unitPrice: number } | null) => void;
};

export function PurchaseBoxFields({ item, salePrice, currency, disabled, onChange }: Props) {
  const saved = item.purchaseDetails;
  const [f, setF] = useState(() => ({
    boxes: toText(saved?.boxes),
    boxPrice: toText(saved?.boxPrice),
    perBox: toText(saved?.unitsPerBox),
    bonus: toText(saved?.bonusQuantity),
    bonusUnit: saved?.bonusUnit || 'units',
    hasDiscount: Boolean(saved?.discountPercent),
    discount: toText(saved?.discountPercent),
    lot: saved?.lotNumber || '',
    expires: isoToText(saved?.expirationDate),
    sale: toText(saved?.salePrice),
  }));

  const byBox = toNumber(f.boxes) > 0 && toNumber(f.perBox) > 0;
  const money = (value: number) => `${currency === 'USD' ? '$' : 'C$'} ${value.toLocaleString('es-NI', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  const update = (patch: Partial<typeof f>) => {
    const next = { ...f, ...patch };
    setF(next);
    const unitsPerBox = toNumber(next.perBox);
    const units = toNumber(next.boxes) * unitsPerBox;
    const discountPercent = next.hasDiscount ? toNumber(next.discount) : 0;
    const bonusQuantity = toNumber(next.bonus);
    const bonusUnit = next.bonusUnit === 'boxes' ? 'boxes' : 'units';
    const expiry = parseDate(next.expires);
    const totals = units > 0 && toNumber(next.boxPrice) > 0
      ? { quantity: units, unitPrice: Number(((toNumber(next.boxPrice) / unitsPerBox) * (1 - Math.min(100, discountPercent) / 100)).toFixed(4)) }
      : null;
    onChange({
      boxes: toNumber(next.boxes),
      boxPrice: toNumber(next.boxPrice),
      unitsPerBox,
      bonusQuantity,
      bonusUnit,
      bonusUnits: bonusUnit === 'boxes' ? bonusQuantity * unitsPerBox : bonusQuantity,
      discountPercent,
      lotNumber: next.lot.trim() || null,
      expirationDate: expiry ? next.expires.split('/').reverse().join('-') : null,
      salePrice: toNumber(next.sale) || null,
      expiryInvalid: Boolean(next.expires) && !expiry,
    }, totals);
  };

  const quantity = Number(item.quantity || 0);
  const unitCost = Number(item.unitPrice || 0) * (1 + Number(item.taxRate || 0) / 100);
  const bonusUnits = toNumber(f.bonus) * (f.bonusUnit === 'boxes' ? toNumber(f.perBox) : 1);
  const sale = f.sale === '' ? salePrice : toNumber(f.sale);
  const gain = sale - unitCost;
  const margin = unitCost > 0 ? (gain / unitCost) * 100 : 0;

  const numberInput = (key: 'boxes' | 'boxPrice' | 'perBox' | 'bonus' | 'discount', label: string, off = false) => (
    <Input type="number" min="0" step="any" inputMode="decimal" aria-label={label} disabled={disabled || off} value={f[key]} onChange={(e) => update({ [key]: e.target.value })} className="h-8 text-right text-xs" />
  );

  return (
    <div className="mt-3 grid min-w-0 grid-cols-1 gap-3 2xl:grid-cols-3">
      <section className="min-w-0 rounded-xl border border-border/60 bg-muted/20 p-3">
        <p className="mb-2 text-xs font-black uppercase tracking-widest text-primary">Empaque</p>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <Field label="Cajas">{numberInput('boxes', 'Cantidad de cajas')}</Field>
          <Field label="Precio por caja">{numberInput('boxPrice', 'Precio por caja')}</Field>
          <Field label="Unid. por caja">{numberInput('perBox', 'Unidades por caja')}</Field>
        </div>
        <p className="mt-2 text-[11px] text-muted-foreground">
          {byBox ? <>{toNumber(f.boxes)} × {toNumber(f.perBox)} = <strong className="text-foreground">{quantity} unidades</strong> a {money(Number(item.unitPrice || 0))} c/u</> : 'Llene las tres casillas y la cantidad se calcula sola.'}
        </p>
      </section>

      <section className="min-w-0 rounded-xl border border-border/60 bg-muted/20 p-3">
        <p className="mb-2 text-xs font-black uppercase tracking-widest text-primary">Bonificación y descuento</p>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <Field label="Bonificado (sin costo)">
            <span className="flex gap-1">
              {numberInput('bonus', 'Cantidad bonificada')}
              <select aria-label="Tipo de bonificación" disabled={disabled} value={f.bonusUnit} onChange={(e) => update({ bonusUnit: e.target.value as 'units' | 'boxes' })} className="h-8 w-20 shrink-0 rounded-md border border-input bg-background px-1 text-xs">
                <option value="units">unid.</option>
                <option value="boxes">cajas</option>
              </select>
            </span>
          </Field>
          <Field label="Descuento %">
            <span className="flex items-center gap-2">
              <input type="checkbox" aria-label="Este producto lleva descuento" className="size-4 shrink-0" disabled={disabled} checked={f.hasDiscount} onChange={(e) => update({ hasDiscount: e.target.checked })} />
              {numberInput('discount', 'Porcentaje de descuento', !f.hasDiscount)}
            </span>
          </Field>
        </div>
        <p className="mt-2 text-[11px] text-muted-foreground">Al inventario entran <strong className="text-foreground">{quantity + bonusUnits} unidades</strong>{bonusUnits > 0 ? ` (${bonusUnits} bonificadas, sin cobro)` : ''}.</p>
      </section>

      <section className="min-w-0 rounded-xl border border-border/60 bg-muted/20 p-3">
        <p className="mb-2 text-xs font-black uppercase tracking-widest text-primary">Lote y venta</p>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <Field label="Lote"><Input aria-label="Lote" maxLength={80} disabled={disabled} value={f.lot} onChange={(e) => update({ lot: e.target.value })} className="h-8 text-xs" /></Field>
          <div className="min-w-0">
            <span className="mb-1 block text-[10px] text-foreground">Vence</span>
            <ExpiryField value={f.expires} disabled={disabled} onChange={(expires) => update({ expires })} />
          </div>
          <Field label="Precio de venta por unidad"><Input type="number" min="0" step="any" aria-label="Precio de venta por unidad" disabled={disabled} value={f.sale === '' ? (salePrice || '') : f.sale} onChange={(e) => update({ sale: e.target.value })} className="h-8 text-right text-xs" /></Field>
          <Field label="Margen"><p className="flex h-8 items-center justify-end text-xs font-black tabular-nums">{unitCost > 0 && sale > 0 ? `${margin.toFixed(2)}% · ${money(gain)}` : '—'}</p></Field>
        </div>
      </section>
    </div>
  );
}
