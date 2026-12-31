import { useState } from 'react';
import { useCashMovementCategories } from '../../../hooks/useCashMovementCategories';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from '../../ui/dialog';
import { Button } from '../../ui/button';
import { Input } from '../../ui/input';
import { Label } from '../../ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../ui/select';
import { ArrowDownToLine, ArrowUpFromLine } from 'lucide-react';
import { toast } from '@/app/services/toast';
import { hasPaymentReferenceField, requiresPaymentReference } from '../../../utils/paymentMethods';

interface MovimientoManualModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onAddMovement: (dto: any) => Promise<void>;
}

export function MovimientoManualModal({ open, onOpenChange, onAddMovement }: MovimientoManualModalProps) {
  const [type, setType] = useState<'ENTRY' | 'EXIT'>('ENTRY');
  const [amountNIO, setAmountNIO] = useState('');
  const [amountUSD, setAmountUSD] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'CASH' | 'TRANSFER' | 'CHECK' | 'CARD'>('CASH');
  const [description, setDescription] = useState('');
  const [reference, setReference] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [categoryId, setCategoryId] = useState('');
  const [optionId, setOptionId] = useState('');
  const categories = useCashMovementCategories(open).data || [];
  const category = categories.find((item) => item.id === categoryId);

  const resetForm = () => {
    setType('ENTRY');
    setAmountNIO('');
    setAmountUSD('');
    setPaymentMethod('CASH');
    setDescription('');
    setReference('');
    setCategoryId('');
    setOptionId('');
  };

  const handleSubmit = async () => {
    if (!description.trim()) {
      toast.error('Debe ingresar una descripción');
      return;
    }
    if (requiresPaymentReference(paymentMethod) && !reference.trim()) {
      toast.error('La referencia es obligatoria para tarjeta, transferencia o cheque');
      return;
    }
    if (category?.hasOptions && !category.options.some((option) => option.id === optionId)) {
      toast.error(`Seleccione una opción de «${category.name}»`);
      return;
    }
    const nio = parseFloat(amountNIO) || 0;
    const usd = parseFloat(amountUSD) || 0;
    if (nio === 0 && usd === 0) {
      toast.error('Debe ingresar al menos un monto');
      return;
    }

    try {
      setSubmitting(true);
      await onAddMovement({
        type,
        amountNIO: nio,
        amountUSD: usd,
        paymentMethod,
        description,
        reference,
        categoryId: category?.id,
        optionId: category?.hasOptions ? optionId : undefined,
      });
      toast.success(type === 'ENTRY' ? 'Entrada registrada' : 'Salida registrada');
      onOpenChange(false);
      resetForm();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Error al registrar movimiento');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(val) => { onOpenChange(val); if(!val) resetForm(); }}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-[425px]">
        <DialogHeader>
          <DialogTitle>Movimiento de Caja</DialogTitle>
          <DialogDescription>Registre ingresos extra o salidas de dinero operativo.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 py-4">
          
          <div className="flex bg-muted p-1 rounded-xl gap-1">
            <Button 
              variant={type === 'ENTRY' ? 'default' : 'ghost'}
              className={`flex-1 rounded-lg ${type === 'ENTRY' ? 'bg-primary hover:bg-primary/90 text-primary-foreground shadow-sm' : 'text-muted-foreground hover:bg-primary/10'}`}
              onClick={() => setType('ENTRY')}
            >
              <ArrowDownToLine className="size-4 mr-2" /> Entrada
            </Button>
            <Button 
              variant={type === 'EXIT' ? 'destructive' : 'ghost'}
              className={`flex-1 rounded-lg ${type === 'EXIT' ? 'shadow-sm' : 'text-muted-foreground hover:bg-destructive/10'}`}
              onClick={() => setType('EXIT')}
            >
              <ArrowUpFromLine className="size-4 mr-2" /> Salida
            </Button>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label>Monto Córdobas (C$)</Label>
              <Input type="number" min="0" step="0.01" value={amountNIO} onChange={e => setAmountNIO(e.target.value)} placeholder="0.00" currencyPrecision />
            </div>
            <div className="space-y-2">
              <Label>Monto Dólares ($)</Label>
              <Input type="number" min="0" step="0.01" value={amountUSD} onChange={e => setAmountUSD(e.target.value)} placeholder="0.00" currencyPrecision />
            </div>
          </div>

          <div className="space-y-2">
            <Label>Forma de Pago</Label>
            <Select value={paymentMethod} onValueChange={(v: any) => { setPaymentMethod(v); if (!requiresPaymentReference(v)) setReference(''); }}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="CASH">Efectivo</SelectItem>
                <SelectItem value="TRANSFER">Transferencia / Depósito</SelectItem>
                <SelectItem value="CHECK">Cheque</SelectItem>
                <SelectItem value="CARD">Tarjeta</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {categories.length > 0 && <div className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2">
            <div className={`min-w-0 space-y-2 ${category?.hasOptions ? '' : 'sm:col-span-2'}`}>
              <Label>Categoría</Label>
              <Select value={categoryId || 'NONE'} onValueChange={(value) => { setCategoryId(value === 'NONE' ? '' : value); setOptionId(''); }}>
                <SelectTrigger aria-label="Categoría del movimiento"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="NONE">Sin categoría</SelectItem>
                  {categories.map((item) => <SelectItem key={item.id} value={item.id}>{item.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            {category?.hasOptions && <div className="min-w-0 space-y-2">
              <Label required>Opción</Label>
              <Select value={optionId} onValueChange={setOptionId}>
                <SelectTrigger aria-label={`Opción de ${category.name}`}><SelectValue placeholder="Seleccione" /></SelectTrigger>
                <SelectContent>
                  {category.options.map((option) => <SelectItem key={option.id} value={option.id}>{option.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>}
          </div>}

          <div className="space-y-2">
            <Label htmlFor="manual-cash-movement-description" required>Descripción / Motivo</Label>
            <Input id="manual-cash-movement-description" value={description} onChange={e => setDescription(e.target.value)} placeholder="Ej. Pago de proveedor, Fondo extra..." required aria-required="true" />
          </div>

          {hasPaymentReferenceField(paymentMethod) && <div className="space-y-2">
            <Label htmlFor="manual-cash-movement-reference" required={requiresPaymentReference(paymentMethod)}>Referencia</Label>
            <Input id="manual-cash-movement-reference" value={reference} onChange={e => setReference(e.target.value)} placeholder="Transferencia, cheque o voucher..." required={requiresPaymentReference(paymentMethod)} />
          </div>}

        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={submitting}>Cancelar</Button>
          <Button onClick={handleSubmit} disabled={submitting} className={type === 'ENTRY' ? 'bg-primary hover:bg-primary/90 text-primary-foreground' : 'bg-destructive hover:bg-destructive/90 text-destructive-foreground'}>
            Guardar {type === 'ENTRY' ? 'Entrada' : 'Salida'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
