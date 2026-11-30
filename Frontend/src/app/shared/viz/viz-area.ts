import { CommonModule } from '@angular/common';
import { AfterViewInit, ChangeDetectionStrategy, ChangeDetectorRef, Component, ElementRef, Input, OnChanges, OnDestroy } from '@angular/core';
import { niceTicks } from './viz-utils';

export interface VizPoint { label: string; value: number; }

/**
 * Serie única en el tiempo (área + línea 2px) con crosshair y tooltip.
 * Una sola escala Y; el título de la tarjeta nombra la serie (sin leyenda).
 */
@Component({
  selector: 'viz-area',
  standalone: true,
  imports: [CommonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="viz" [style.height.px]="height" (pointerleave)="hover = -1">
      <svg *ngIf="width > 0" [attr.width]="width" [attr.height]="height" [attr.viewBox]="'0 0 ' + width + ' ' + height" role="img" [attr.aria-label]="ariaLabel">
        <defs>
          <linearGradient [attr.id]="gradId" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="var(--viz-1)" stop-opacity="0.28" />
            <stop offset="100%" stop-color="var(--viz-1)" stop-opacity="0" />
          </linearGradient>
        </defs>
        <g class="grid">
          <g *ngFor="let t of ticks">
            <line [attr.x1]="pad.l" [attr.x2]="width - pad.r" [attr.y1]="y(t)" [attr.y2]="y(t)" />
            <text [attr.x]="pad.l - 8" [attr.y]="y(t)" text-anchor="end" dominant-baseline="middle">{{ tickFormat(t) }}</text>
          </g>
        </g>
        <path class="area" [attr.d]="areaPath" [attr.fill]="'url(#' + gradId + ')'" />
        <path class="line" [attr.d]="linePath" />
        <g class="x-labels">
          <text *ngFor="let p of points; let i = index" [attr.x]="x(i)" [attr.y]="height - 6" text-anchor="middle"
                [class.muted]="!showLabel(i)">{{ showLabel(i) ? p.label : '' }}</text>
        </g>
        <g *ngIf="hover >= 0">
          <line class="crosshair" [attr.x1]="x(hover)" [attr.x2]="x(hover)" [attr.y1]="pad.t" [attr.y2]="height - pad.b" />
          <circle class="dot" [attr.cx]="x(hover)" [attr.cy]="y(points[hover].value)" r="5" />
        </g>
        <circle *ngIf="hover < 0 && points.length" class="dot" [attr.cx]="x(points.length - 1)" [attr.cy]="y(points[points.length - 1].value)" r="4" />
        <rect class="hit" [attr.x]="pad.l" [attr.y]="0" [attr.width]="width - pad.l - pad.r" [attr.height]="height"
              (pointermove)="onMove($event)" (pointerdown)="onMove($event)" />
      </svg>
      <div class="tip" *ngIf="hover >= 0" [style.left.px]="tipLeft" [style.top.px]="pad.t">
        <span>{{ points[hover].label }}</span>
        <strong>{{ valueFormat(points[hover].value) }}</strong>
      </div>
    </div>
    <table class="sr-only">
      <caption>{{ ariaLabel }}</caption>
      <tr *ngFor="let p of points"><th scope="row">{{ p.label }}</th><td>{{ valueFormat(p.value) }}</td></tr>
    </table>
  `,
  styleUrl: './viz.scss'
})
export class VizAreaComponent implements AfterViewInit, OnChanges, OnDestroy {
  @Input() points: VizPoint[] = [];
  @Input() height = 260;
  @Input() ariaLabel = '';
  @Input() valueFormat: (v: number) => string = v => String(v);
  @Input() tickFormat: (v: number) => string = v => String(v);

  width = 0;
  hover = -1;
  ticks: number[] = [];
  areaPath = '';
  linePath = '';
  readonly pad = { t: 16, r: 16, b: 28, l: 56 };
  readonly gradId = 'viz-area-' + Math.random().toString(36).slice(2, 8);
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

  get tipLeft(): number {
    const x = this.x(this.hover);
    return Math.min(Math.max(x - 70, 0), Math.max(this.width - 150, 0));
  }

  x(i: number): number {
    const n = Math.max(this.points.length - 1, 1);
    return this.pad.l + (i / n) * (this.width - this.pad.l - this.pad.r);
  }

  y(v: number): number {
    return this.pad.t + (1 - v / this.max) * (this.height - this.pad.t - this.pad.b);
  }

  showLabel(i: number): boolean {
    const n = this.points.length;
    const room = Math.max(1, Math.floor((this.width - this.pad.l - this.pad.r) / 52));
    const step = Math.ceil(n / room);
    return i % step === 0 || i === n - 1;
  }

  onMove(ev: PointerEvent): void {
    const rect = (ev.currentTarget as SVGRectElement).ownerSVGElement!.getBoundingClientRect();
    const px = ev.clientX - rect.left;
    const n = this.points.length;
    if (!n) return;
    const i = Math.round(((px - this.pad.l) / (this.width - this.pad.l - this.pad.r)) * (n - 1));
    this.hover = Math.max(0, Math.min(n - 1, i));
  }

  private build(): void {
    const values = this.points.map(p => p.value || 0);
    this.ticks = niceTicks(Math.max(...values, 0), 4);
    this.max = this.ticks[this.ticks.length - 1] || 1;
    if (!this.width || !this.points.length) { this.areaPath = this.linePath = ''; return; }
    const pts = this.points.map((p, i) => [this.x(i), this.y(p.value || 0)]);
    this.linePath = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ');
    const base = this.y(0);
    this.areaPath = `${this.linePath} L${pts[pts.length - 1][0].toFixed(1)},${base} L${pts[0][0].toFixed(1)},${base} Z`;
  }
}
