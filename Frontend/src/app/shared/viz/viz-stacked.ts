import { CommonModule } from '@angular/common';
import { AfterViewInit, ChangeDetectionStrategy, ChangeDetectorRef, Component, ElementRef, Input, OnChanges, OnDestroy } from '@angular/core';
import { niceTicks } from './viz-utils';

export interface VizSeries { name: string; color: string; values: number[]; }

/**
 * Barras apiladas por categoría (meses). Datos-end redondeado 4px anclado a la base,
 * 2px de separación entre segmentos, leyenda siempre visible y tooltip por columna.
 */
@Component({
  selector: 'viz-stacked',
  standalone: true,
  imports: [CommonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ul class="legend">
      <li *ngFor="let s of series"><i [style.background]="s.color"></i>{{ s.name }}<b>{{ sum(s) }}</b></li>
    </ul>
    <div class="viz" [style.height.px]="height" (pointerleave)="hover = -1">
      <svg *ngIf="width > 0" [attr.width]="width" [attr.height]="height" [attr.viewBox]="'0 0 ' + width + ' ' + height" role="img" [attr.aria-label]="ariaLabel">
        <g class="grid">
          <g *ngFor="let t of ticks">
            <line [attr.x1]="pad.l" [attr.x2]="width - pad.r" [attr.y1]="y(t)" [attr.y2]="y(t)" />
            <text [attr.x]="pad.l - 8" [attr.y]="y(t)" text-anchor="end" dominant-baseline="middle">{{ t }}</text>
          </g>
        </g>
        <g *ngFor="let c of columns; let i = index" [class.dim]="hover >= 0 && hover !== i">
          <rect *ngFor="let seg of c.segs" [attr.x]="seg.x" [attr.y]="seg.y" [attr.width]="seg.w" [attr.height]="seg.h"
                [attr.fill]="seg.color" [attr.rx]="seg.top ? 4 : 0" />
          <rect *ngFor="let seg of c.segs; let last = last" [attr.x]="seg.x" [attr.y]="seg.y + seg.h - (seg.top ? 4 : 0)" [attr.width]="seg.w"
                [attr.height]="seg.top && seg.h > 4 ? 4 : 0" [attr.fill]="seg.color" />
          <text class="xl" [attr.x]="c.cx" [attr.y]="height - 6" text-anchor="middle">{{ showLabel(i) ? categories[i] : '' }}</text>
          <rect class="hit" [attr.x]="c.cx - slot / 2" y="0" [attr.width]="slot" [attr.height]="height"
                (pointerenter)="hover = i" (pointerdown)="hover = i" />
        </g>
      </svg>
      <div class="tip" *ngIf="hover >= 0" [style.left.px]="tipLeft" [style.top.px]="pad.t">
        <span>{{ categories[hover] }}</span>
        <div class="tip-row" *ngFor="let s of series"><i [style.background]="s.color"></i>{{ s.name }}<b>{{ s.values[hover] || 0 }}</b></div>
        <div class="tip-row total">Total<b>{{ total(hover) }}</b></div>
      </div>
    </div>
    <table class="sr-only">
      <caption>{{ ariaLabel }}</caption>
      <tr><th>Mes</th><th *ngFor="let s of series">{{ s.name }}</th></tr>
      <tr *ngFor="let c of categories; let i = index"><th scope="row">{{ c }}</th><td *ngFor="let s of series">{{ s.values[i] || 0 }}</td></tr>
    </table>
  `,
  styleUrl: './viz.scss'
})
export class VizStackedComponent implements AfterViewInit, OnChanges, OnDestroy {
  @Input() categories: string[] = [];
  @Input() series: VizSeries[] = [];
  @Input() height = 260;
  @Input() ariaLabel = '';

  width = 0;
  hover = -1;
  ticks: number[] = [];
  slot = 0;
  columns: Array<{ cx: number; segs: Array<{ x: number; y: number; w: number; h: number; color: string; top: boolean }> }> = [];
  readonly pad = { t: 16, r: 12, b: 28, l: 40 };
  private max = 1;
  private ro?: ResizeObserver;

  constructor(private el: ElementRef<HTMLElement>, private cdr: ChangeDetectorRef) {}

  ngAfterViewInit(): void {
    this.ro = new ResizeObserver(entries => {
      const w = Math.floor(entries[0].contentRect.width);
      if (w !== this.width) { this.width = w; this.build(); this.cdr.detectChanges(); }
    });
    this.ro.observe(this.el.nativeElement);
  }
  ngOnChanges(): void { this.build(); }
  ngOnDestroy(): void { this.ro?.disconnect(); }

  sum(s: VizSeries): number { return s.values.reduce((a, b) => a + (b || 0), 0); }
  total(i: number): number { return this.series.reduce((a, s) => a + (s.values[i] || 0), 0); }

  get tipLeft(): number {
    const c = this.columns[this.hover];
    if (!c) return 0;
    return Math.min(Math.max(c.cx - 80, 0), Math.max(this.width - 170, 0));
  }

  y(v: number): number { return this.pad.t + (1 - v / this.max) * (this.height - this.pad.t - this.pad.b); }

  showLabel(i: number): boolean {
    const step = Math.ceil(this.categories.length / Math.max(1, Math.floor((this.width - this.pad.l - this.pad.r) / 44)));
    return i % step === 0 || i === this.categories.length - 1;
  }

  private build(): void {
    const totals = this.categories.map((_, i) => this.total(i));
    this.ticks = niceTicks(Math.max(...totals, 0), 4);
    this.max = this.ticks[this.ticks.length - 1] || 1;
    if (!this.width || !this.categories.length) { this.columns = []; return; }
    const inner = this.width - this.pad.l - this.pad.r;
    this.slot = inner / this.categories.length;
    const barW = Math.max(6, Math.min(36, this.slot * 0.56));
    const gap = 2;
    this.columns = this.categories.map((_, i) => {
      const cx = this.pad.l + this.slot * (i + 0.5);
      let acc = 0;
      const segs: Array<{ x: number; y: number; w: number; h: number; color: string; top: boolean }> = [];
      const present = this.series.filter(s => (s.values[i] || 0) > 0);
      present.forEach((s, k) => {
        const v = s.values[i] || 0;
        const y0 = this.y(acc);
        const y1 = this.y(acc + v);
        acc += v;
        const isTop = k === present.length - 1;
        const h = Math.max(1, y0 - y1 - (k > 0 ? gap : 0));
        segs.push({ x: cx - barW / 2, y: y1, w: barW, h, color: s.color, top: isTop });
      });
      return { cx, segs };
    });
  }
}
