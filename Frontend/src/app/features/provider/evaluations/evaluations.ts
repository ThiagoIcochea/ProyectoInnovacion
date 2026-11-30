// Backend touchpoint: GET /api/evaluaciones/proveedor (evaluaciones recibidas por el proveedor autenticado).
import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { ChangeDetectorRef, Component, OnInit } from '@angular/core';
import { extractValidationMessage } from '../../../core/utils/form-validation';
import { APP_API_BASE_URL } from '../../../core/constants/app.constants';
import { VizRankedComponent, VizRankedRow } from '../../../shared/viz/viz-ranked';

interface EvalItem {
  idEvaluacion: number;
  idSolicitud: number;
  codigo: string;
  promedio: number;
  estrellasServicio: number;
  estrellasCalidad: number;
  estrellasTiempo: number;
  estrellasComunicacion: number;
  comentario: string | null;
  fecha: string;
}

interface Recibidas {
  total: number;
  promedio: number | null;
  dimensiones: Record<'servicio' | 'calidad' | 'tiempo' | 'comunicacion', number | null>;
  distribucion: Array<{ estrellas: number; cantidad: number }>;
  evaluaciones: EvalItem[];
}

@Component({
  selector: 'app-provider-evaluations',
  standalone: true,
  imports: [CommonModule, VizRankedComponent],
  templateUrl: './evaluations.html',
  styleUrl: './evaluations.scss'
})
export class ProviderEvaluationsComponent implements OnInit {
  loading = true;
  error = '';
  data: Recibidas | null = null;
  filtro: 0 | 1 | 2 | 3 | 4 | 5 = 0;
  dims: Array<{ label: string; value: number | null }> = [];
  dist: VizRankedRow[] = [];

  constructor(private http: HttpClient, private cdr: ChangeDetectorRef) {}

  ngOnInit(): void { this.cargar(); }

  cargar(): void {
    this.loading = true;
    this.error = '';
    this.http.get<Recibidas>(`${APP_API_BASE_URL}/evaluaciones/proveedor`).subscribe({
      next: (res) => {
        this.data = res;
        const d = res.dimensiones || ({} as Recibidas['dimensiones']);
        this.dims = [
          { label: 'Atención y servicio', value: d.servicio },
          { label: 'Calidad del producto', value: d.calidad },
          { label: 'Tiempo de entrega', value: d.tiempo },
          { label: 'Comunicación', value: d.comunicacion }
        ];
        this.dist = (res.distribucion || []).map(x => ({
          label: `${x.estrellas} ${x.estrellas === 1 ? 'estrella' : 'estrellas'}`,
          value: x.cantidad,
          display: `${x.cantidad}${res.total ? ` · ${Math.round((x.cantidad / res.total) * 100)}%` : ''}`
        }));
        this.loading = false;
        this.cdr.detectChanges();
      },
      error: (err) => {
        this.error = extractValidationMessage(err, 'No se pudieron cargar tus evaluaciones.');
        this.loading = false;
        this.cdr.detectChanges();
      }
    });
  }

  get lista(): EvalItem[] {
    const items = this.data?.evaluaciones || [];
    return this.filtro ? items.filter(e => Math.round(e.promedio) === this.filtro) : items;
  }

  get peorDimension(): string | null {
    const vals = this.dims.filter(d => d.value != null) as Array<{ label: string; value: number }>;
    if (vals.length < 2) return null;
    const min = vals.reduce((a, b) => (b.value < a.value ? b : a));
    const max = vals.reduce((a, b) => (b.value > a.value ? b : a));
    return max.value - min.value >= 0.3 ? min.label : null;
  }

  estrellas(v: number | null): number[] {
    const n = Math.round(v || 0);
    return [1, 2, 3, 4, 5].map(i => (i <= n ? 1 : 0));
  }

  fecha(f: string): string {
    return f ? new Date(f).toLocaleDateString('es-PE', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
  }
}
