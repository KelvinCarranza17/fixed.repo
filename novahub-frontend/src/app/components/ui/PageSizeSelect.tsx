import { PAGE_SIZE_OPTIONS } from '../../utils/pageSize';

/** Selector de «registros por página» para las listas que no usan `EditableDataTable`. */
export function PageSizeSelect({ value, onChange }: { value: number; onChange: (size: number) => void }) {
  return (
    <label className="flex items-center gap-2 whitespace-nowrap text-xs text-muted-foreground">
      Por página
      <select
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        className="h-8 rounded-md border border-input bg-background px-2 font-bold text-foreground"
        aria-label="Registros por página"
      >
        {PAGE_SIZE_OPTIONS.map((size) => <option key={size} value={size}>{size}</option>)}
      </select>
    </label>
  );
}
