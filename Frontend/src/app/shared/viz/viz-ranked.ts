import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, Input } from '@angular/core';

export interface VizRankedRow { label: string; value: number; display: string; meta?: string; }

/**
 * Barras horizontales ordenadas (una sola serie, un solo color). El valor va rotulado
 * directamente en cada fila, así que no hace falta tooltip para leerlo.
 */
@Component({
  selector: 'viz-ranked',
  standalone: true,
  imports: [CommonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ol class="ranked" [attr.aria-label]="ariaLabel">
      <li *ngFor="let r of rows" [title]="r.label + ': ' + r.display + (r.meta ? ' · ' + r.meta : '')">
        <div class="ranked__head">
          <span class="ranked__label">{{ r.label }}</span>
          <span class="ranked__value">{{ r.display }}</span>
        </div>
        <div class="ranked__track">
          <span class="ranked__bar" [style.width.%]="pct(r.value)" [style.background]="color"></span>
        </div>
        <small *ngIf="r.meta" class="ranked__meta">{{ r.meta }}</small>
      </li>
    </ol>
  `,
  styleUrl: './viz.scss'
})
export class VizRankedComponent {
  @Input() rows: VizRankedRow[] = [];
  @Input() color = 'var(--viz-1)';
  @Input() ariaLabel = '';

  pct(v: number): number {
    const max = Math.max(...this.rows.map(r => r.value || 0), 0);
    if (!max || !v) return 0;
    return Math.max(2, (v / max) * 100);
  }
}
