// Backend touchpoint: GET /api/solicitudes/admin/analitica?meses=N (agregados del dashboard admin).
import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { ChangeDetectorRef, Component, HostListener, OnInit } from '@angular/core';
import { RouterLink } from '@angular/router';
import { APP_API_BASE_URL } from '../../../core/constants/app.constants';
import { extractValidationMessage } from '../../../core/utils/form-validation';
import { VizAreaComponent, VizPoint } from '../../../shared/viz/viz-area';
import { VizRankedComponent, VizRankedRow } from '../../../shared/viz/viz-ranked';
import { VizSeries, VizStackedComponent } from '../../../shared/viz/viz-stacked';
import { compactNumber, money, monthLabel } from '../../../shared/viz/viz-utils';

interface Analitica {
  generadoEn: string;
  meses: number;
  kpis: Record<string, number | null>;
  serieMensual: Array<{ mes: string; solicitudes: number; completadas: number; canceladas: number; volumen: number; nuevosUsuarios: number }>;
  porEstado: Array<{ estado: string; etiqueta: string; grupo: 'curso' | 'completada' | 'fallida' | 'otro'; cantidad: number }>;
  topProveedores: Array<{ idProveedor: number; razonSocial: string; solicitudes: number; volumen: number; calificacion: number | null }>;
  categorias: Array<{ categoria: string; volumen: number; unidades: number }>;
  evaluaciones: {
    total: number;
    promedio: number | null;
    tasaEvaluacion: number;
    dimensiones: Record<'servicio' | 'calidad' | 'tiempo' | 'comunicacion', number | null>;
    distribucion: Array<{ estrellas: number; cantidad: number }>;
    recientes: Array<{ idSolicitud: number; proveedor: string; promedio: number; comentario: string | null; fecha: string }>;
  };
  reclamos: Record<string, number>;
}

interface Kpi { label: string; value: string; detail: string; delta?: { text: string; up: boolean } | null; }

@Component({
  selector: 'app-admin-dashboard',
  standalone: true,
  imports: [CommonModule, RouterLink, VizAreaComponent, VizStackedComponent, VizRankedComponent],
  templateUrl: './dashboard.html',
  styleUrl: './dashboard.scss'
})
export class AdminDashboardComponent implements OnInit {
  readonly periodos = [3, 6, 12];
  meses = 6;
  loading = true;
  error = '';
  data: Analitica | null = null;
  exportOpen = false;

  kpis: Kpi[] = [];
  secundarios: Array<{ label: string; value: string }> = [];
  volumen: VizPoint[] = [];
  mesesLabels: string[] = [];
  solicitudesSeries: VizSeries[] = [];
  grupos: Array<{ key: string; label: string; value: number; pct: number; color: string }> = [];
  estados: VizRankedRow[] = [];
  proveedores: VizRankedRow[] = [];
  categorias: VizRankedRow[] = [];
  dimensiones: Array<{ label: string; value: number | null }> = [];
  distribucion: VizRankedRow[] = [];

  readonly money = (v: number) => money(v);
  readonly moneyTick = (v: number) => (v >= 1000 ? `S/ ${compactNumber(v)}` : `S/ ${v}`);

  constructor(private http: HttpClient, private cdr: ChangeDetectorRef) {}

  ngOnInit(): void {
    this.cargar();
  }

  @HostListener('document:keydown.escape')
  closeMenu(): void { this.exportOpen = false; }

  @HostListener('document:click', ['$event'])
  onDocClick(ev: MouseEvent): void {
    if (!(ev.target as HTMLElement)?.closest?.('.export')) this.exportOpen = false;
  }

  cambiarPeriodo(m: number): void {
    if (m === this.meses || this.loading) return;
    this.meses = m;
    this.cargar();
  }

  cargar(): void {
    this.loading = true;
    this.error = '';
    this.http.get<Analitica>(`${APP_API_BASE_URL}/solicitudes/admin/analitica`, { params: { meses: this.meses } }).subscribe({
      next: (res) => {
        this.data = res;
        this.preparar(res);
        this.loading = false;
        this.cdr.detectChanges();
      },
      error: (err) => {
        this.error = err?.status === 0
          ? 'El servidor está despertando. Vuelve a intentarlo en unos segundos.'
          : extractValidationMessage(err, 'No se pudieron cargar los indicadores.');
        this.loading = false;
        this.cdr.detectChanges();
      }
    });
  }

  private preparar(d: Analitica): void {
    const k = d.kpis || {};
    const serie = d.serieMensual || [];
    const ult = serie[serie.length - 1];
    const prev = serie[serie.length - 2];
    const delta = (a?: number, b?: number) => {
      if (a == null || b == null || !b) return null;
      const p = ((a - b) / b) * 100;
      return { text: `${p >= 0 ? '+' : ''}${p.toFixed(0)}% vs. mes anterior`, up: p >= 0 };
    };

    this.kpis = [
      { label: 'Volumen transaccional', value: money(Number(k['volumenTotal'] || 0)), detail: `Ticket promedio ${money(Number(k['ticketPromedio'] || 0))}`, delta: delta(Number(ult?.volumen), Number(prev?.volumen)) },
      { label: 'Solicitudes RFQ', value: this.n(k['solicitudesTotal']), detail: `${this.n(k['solicitudesEnCurso'])} en curso · ${this.n(k['solicitudesCompletadas'])} completadas`, delta: delta(ult?.solicitudes, prev?.solicitudes) },
      { label: 'Tasa de cumplimiento', value: `${Number(k['tasaCumplimiento'] || 0).toFixed(1)}%`, detail: `${this.n(k['solicitudesFallidas'])} canceladas o no entregadas` },
      { label: 'Calificación promedio', value: k['calificacionPromedio'] != null ? `${Number(k['calificacionPromedio']).toFixed(1)} / 5` : 'Sin datos', detail: `${this.n(k['evaluacionesTotal'])} evaluaciones · ${Number(d.evaluaciones?.tasaEvaluacion || 0).toFixed(0)}% de pedidos evaluados` }
    ];
    this.secundarios = [
      { label: 'Usuarios activos', value: `${this.n(k['usuariosActivos'])} / ${this.n(k['usuariosTotal'])}` },
      { label: 'Proveedores activos', value: `${this.n(k['proveedoresActivos'])} / ${this.n(k['proveedoresTotal'])}` },
      { label: 'Clientes registrados', value: this.n(k['clientes']) },
      { label: 'Reclamos abiertos', value: `${this.n(k['reclamosAbiertos'])} de ${this.n(k['reclamosTotal'])}` }
    ];

    this.mesesLabels = serie.map(m => monthLabel(m.mes));
    this.volumen = serie.map((m, i) => ({ label: this.mesesLabels[i], value: Number(m.volumen || 0) }));
    this.solicitudesSeries = [
      { name: 'En curso', color: 'var(--viz-1)', values: serie.map(m => Math.max(0, m.solicitudes - m.completadas - m.canceladas)) },
      { name: 'Completadas', color: 'var(--viz-2)', values: serie.map(m => m.completadas) },
      { name: 'Canceladas', color: 'var(--viz-3)', values: serie.map(m => m.canceladas) }
    ];

    const total = (d.porEstado || []).reduce((a, e) => a + e.cantidad, 0);
    const byGroup = (g: string) => (d.porEstado || []).filter(e => e.grupo === g).reduce((a, e) => a + e.cantidad, 0);
    this.grupos = [
      { key: 'curso', label: 'En curso', value: byGroup('curso') + byGroup('otro'), pct: 0, color: 'var(--viz-1)' },
      { key: 'completada', label: 'Completadas', value: byGroup('completada'), pct: 0, color: 'var(--viz-2)' },
      { key: 'fallida', label: 'Canceladas', value: byGroup('fallida'), pct: 0, color: 'var(--viz-3)' }
    ].map(g => ({ ...g, pct: total ? (g.value / total) * 100 : 0 }));
    this.estados = (d.porEstado || []).slice(0, 5).map(e => ({
      label: e.etiqueta, value: e.cantidad, display: this.n(e.cantidad),
      meta: total ? `${((e.cantidad / total) * 100).toFixed(0)}% del total` : undefined
    }));

    this.proveedores = (d.topProveedores || []).map(p => ({
      label: p.razonSocial || `Proveedor #${p.idProveedor}`,
      value: Number(p.volumen || 0),
      display: money(Number(p.volumen || 0), 0),
      meta: `${this.n(p.solicitudes)} solicitudes · ${p.calificacion != null ? '★ ' + p.calificacion.toFixed(1) : 'sin evaluaciones'}`
    }));
    this.categorias = (d.categorias || []).map(c => ({
      label: c.categoria, value: Number(c.volumen || 0), display: money(Number(c.volumen || 0), 0), meta: `${this.n(c.unidades)} unidades`
    }));

    const dims = d.evaluaciones?.dimensiones || ({} as Analitica['evaluaciones']['dimensiones']);
    this.dimensiones = [
      { label: 'Servicio', value: dims.servicio ?? null },
      { label: 'Calidad', value: dims.calidad ?? null },
      { label: 'Tiempo de entrega', value: dims.tiempo ?? null },
      { label: 'Comunicación', value: dims.comunicacion ?? null }
    ];
    const evTotal = d.evaluaciones?.total || 0;
    this.distribucion = (d.evaluaciones?.distribucion || []).map(x => ({
      label: `${x.estrellas} ${x.estrellas === 1 ? 'estrella' : 'estrellas'}`,
      value: x.cantidad,
      display: `${this.n(x.cantidad)}${evTotal ? ` · ${((x.cantidad / evTotal) * 100).toFixed(0)}%` : ''}`
    }));
  }

  get hasVolumen(): boolean {
    return this.volumen.some(p => p.value > 0);
  }

  get periodoTexto(): string {
    return this.meses === 12 ? 'últimos 12 meses' : `últimos ${this.meses} meses`;
  }

  get generado(): string {
    return this.data?.generadoEn ? new Date(this.data.generadoEn).toLocaleString('es-PE', { dateStyle: 'medium', timeStyle: 'short' }) : '';
  }

  estrellas(v: number | null): number[] {
    const n = Math.round(v || 0);
    return [1, 2, 3, 4, 5].map(i => (i <= n ? 1 : 0));
  }

  fecha(f: string): string {
    return f ? new Date(f).toLocaleDateString('es-PE', { day: 'numeric', month: 'short' }) : '';
  }

  // ── Exportación ─────────────────────────────────────────────────────

  exportarPdf(): void {
    this.exportOpen = false;
    // El navegador guarda como PDF desde el diálogo de impresión; los estilos @media print
    // dejan solo el reporte (sin menú ni botones) y conservan colores y gráficas.
    setTimeout(() => window.print(), 50);
  }

  exportarCsv(): void {
    this.exportOpen = false;
    const d = this.data;
    if (!d) return;
    const rows: Array<Array<string | number>> = [];
    const blank = () => rows.push([]);
    rows.push(['Dashboard administrativo - Nethink B2B']);
    rows.push(['Periodo', this.periodoTexto]);
    rows.push(['Generado', this.generado]);
    blank();
    rows.push(['Indicador', 'Valor', 'Detalle']);
    this.kpis.forEach(k => rows.push([k.label, k.value, k.detail]));
    this.secundarios.forEach(k => rows.push([k.label, k.value, '']));
    blank();
    rows.push(['Mes', 'Solicitudes', 'Completadas', 'Canceladas', 'Volumen (S/)', 'Nuevos usuarios']);
    d.serieMensual.forEach(m => rows.push([monthLabel(m.mes, true), m.solicitudes, m.completadas, m.canceladas, Number(m.volumen).toFixed(2), m.nuevosUsuarios]));
    blank();
    rows.push(['Estado', 'Solicitudes']);
    d.porEstado.forEach(e => rows.push([e.etiqueta, e.cantidad]));
    blank();
    rows.push(['Proveedor', 'Solicitudes', 'Volumen (S/)', 'Calificación']);
    d.topProveedores.forEach(p => rows.push([p.razonSocial, p.solicitudes, Number(p.volumen).toFixed(2), p.calificacion ?? '']));
    blank();
    rows.push(['Categoría', 'Unidades', 'Volumen (S/)']);
    d.categorias.forEach(c => rows.push([c.categoria, c.unidades, Number(c.volumen).toFixed(2)]));
    blank();
    rows.push(['Evaluaciones', 'Promedio']);
    rows.push(['Global', d.evaluaciones.promedio ?? '']);
    this.dimensiones.forEach(x => rows.push([x.label, x.value ?? '']));
    d.evaluaciones.distribucion.forEach(x => rows.push([`${x.estrellas} estrellas`, x.cantidad]));

    const esc = (v: string | number) => {
      const s = String(v ?? '');
      return /[",;\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const csv = '﻿' + rows.map(r => r.map(esc).join(',')).join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `dashboard-nethink-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  private n(v: unknown): string {
    return Number(v || 0).toLocaleString('es-PE');
  }
}
