/** Ticks "bonitos" (1, 2, 2.5, 5 × 10^n) desde 0 hasta >= max. */
export function niceTicks(max: number, count = 4): number[] {
  if (!max || max <= 0) return [0, 1];
  const raw = max / count;
  const pow = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = [1, 2, 2.5, 5, 10].map(m => m * pow).find(s => s >= raw) || raw;
  const ticks: number[] = [];
  for (let v = 0; v <= max + step * 0.001; v += step) ticks.push(+v.toFixed(6));
  if (ticks[ticks.length - 1] < max) ticks.push(+(ticks[ticks.length - 1] + step).toFixed(6));
  return ticks;
}

export function compactNumber(v: number): string {
  return new Intl.NumberFormat('es-PE', { notation: 'compact', maximumFractionDigits: 1 }).format(v || 0);
}

export function money(v: number, decimals = 2): string {
  return `S/ ${Number(v || 0).toLocaleString('es-PE', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}`;
}

export function monthLabel(ym: string, long = false): string {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(y, (m || 1) - 1, 1);
  const label = new Intl.DateTimeFormat('es-PE', { month: long ? 'long' : 'short' }).format(d).replace('.', '');
  return long ? `${label} ${y}` : label.charAt(0).toUpperCase() + label.slice(1);
}
