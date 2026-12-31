import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from './button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './select';
import { PAGE_SIZE_OPTIONS } from '../../utils/pageSize';

interface ListPagerProps {
  page: number;
  pageSize: number;
  shown: number;
  total: number;
  itemLabel: string;
  onPageChange: (page: number) => void;
  onPageSizeChange: (pageSize: number) => void;
}

/** Pie de paginación para listas que paginan en el navegador. */
export function ListPager({ page, pageSize, shown, total, itemLabel, onPageChange, onPageSizeChange }: ListPagerProps) {
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
      <span>Mostrando {shown} de {total} {itemLabel}</span>
      <div className="flex flex-wrap items-center gap-2">
        <Select value={String(pageSize)} onValueChange={(value) => { onPageSizeChange(Number(value)); onPageChange(1); }}>
          <SelectTrigger className="h-8 w-20" aria-label="Registros por página"><SelectValue /></SelectTrigger>
          <SelectContent>{PAGE_SIZE_OPTIONS.map((size) => <SelectItem key={size} value={String(size)}>{size}</SelectItem>)}</SelectContent>
        </Select>
        <Button type="button" variant="outline" size="sm" className="h-8" aria-label="Página anterior" onClick={() => onPageChange(page - 1)} disabled={page <= 1}><ChevronLeft className="size-4" /></Button>
        <span>Página {page} de {totalPages}</span>
        <Button type="button" variant="outline" size="sm" className="h-8" aria-label="Página siguiente" onClick={() => onPageChange(page + 1)} disabled={page >= totalPages}><ChevronRight className="size-4" /></Button>
      </div>
    </div>
  );
}
