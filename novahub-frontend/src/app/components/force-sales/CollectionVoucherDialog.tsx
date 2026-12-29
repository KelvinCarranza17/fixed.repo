import { useState } from 'react';
import { Bluetooth, Printer } from 'lucide-react';
import { toast } from '../../services/toast';
import type { VoucherLine } from '../../utils/collectionVoucher';
import { Button } from '../ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../ui/dialog';

type Props = {
  lines: VoucherLine[] | null;
  logo?: string;
  onClose: () => void;
  print: { onPrint: (copies: number) => Promise<void>; onPrintThermal: (copies: number) => Promise<void> } | null;
};

/** Vista del voucher de un abono ya registrado, con reimpresión. */
export function CollectionVoucherDialog({ lines, logo, onClose, print }: Props) {
  const [printing, setPrinting] = useState(false);
  const run = async (action: (copies: number) => Promise<void>) => {
    setPrinting(true);
    try {
      await action(1);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo imprimir el recibo.');
    } finally {
      setPrinting(false);
    }
  };

  return (
    <Dialog open={Boolean(lines)} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-h-[90dvh] w-[calc(100vw-1rem)] max-w-md overflow-y-auto rounded-2xl">
        <DialogHeader>
          <DialogTitle className="nh-section-title text-left">Recibo del abono</DialogTitle>
          <DialogDescription className="text-left">Así se imprimirá en el ticket.</DialogDescription>
        </DialogHeader>
        {/* Siempre papel blanco y tinta negra, también en modo oscuro: representa el ticket impreso. */}
        <div className="max-w-full overflow-x-auto rounded-xl border border-border bg-white p-3 text-black">
          {logo && <img src={logo} alt="" className="mx-auto mb-3 max-h-16 max-w-[50%] object-contain grayscale" />}
          <div className="mx-auto w-[32ch] font-mono text-xs font-bold leading-5">
            {lines?.map((line, index) => (
              <p key={index} className={`min-h-5 whitespace-pre ${line.center ? 'text-center' : ''} ${line.underline ? 'underline' : ''}`}>{line.text}</p>
            ))}
          </div>
        </div>
        <DialogFooter className="flex-wrap gap-2">
          <Button type="button" variant="outline" onClick={onClose}>Cerrar</Button>
          <Button type="button" variant="outline" disabled={printing || !print} onClick={() => print && void run(print.onPrintThermal)}><Bluetooth className="mr-1.5 size-4" />Impresora Bluetooth</Button>
          <Button type="button" disabled={printing || !print} onClick={() => print && void run(print.onPrint)}><Printer className="mr-1.5 size-4" />Imprimir desde PDF</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
