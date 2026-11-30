// Backend touchpoint: GET /api/evaluaciones/solicitud/{id} + POST /api/evaluaciones.
import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { ChangeDetectorRef, Component, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { APP_API_BASE_URL } from '../../../core/constants/app.constants';
import { extractValidationMessage } from '../../../core/utils/form-validation';
import { clearSession, saveReturnUrl } from '../../../core/auth/return-url';
import { EvaluacionResponse, NotificationService } from './Notification.service';

type Dimension = 'servicio' | 'calidad' | 'tiempo' | 'comunicacion';

interface ResumenEvaluacion {
  idSolicitud: number;
  codigo: string;
  proveedor: string | null;
  total: number | null;
  estado: string | null;
  fechaEntrega: string | null;
  evaluada: boolean;
  puedeEvaluar: boolean;
  evaluacion: EvaluacionResponse | null;
  cuentaDistinta?: boolean;
  correoPedido?: string | null;
}

@Component({
  selector: 'app-request-evaluation',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './request-evaluation.html',
  styleUrl: './request-evaluation.scss'
})
export class RequestEvaluationComponent implements OnInit {
  readonly dimensiones: Array<{ key: Dimension; label: string; hint: string }> = [
    { key: 'servicio', label: 'Atención y servicio', hint: 'Trato y disposición del proveedor' },
    { key: 'calidad', label: 'Calidad del producto', hint: 'Estado y funcionamiento de los equipos' },
    { key: 'tiempo', label: 'Tiempo de entrega', hint: 'Cumplimiento del plazo prometido' },
    { key: 'comunicacion', label: 'Comunicación', hint: 'Claridad y rapidez en sus respuestas' }
  ];
  readonly etiquetas = ['', 'Muy malo', 'Malo', 'Regular', 'Bueno', 'Excelente'];

  solicitudId = 0;
  resumen: ResumenEvaluacion | null = null;
  loading = true;
  loadError = '';

  ratings: Record<Dimension, number> = { servicio: 0, calidad: 0, tiempo: 0, comunicacion: 0 };
  hoverRating: Partial<Record<Dimension, number>> = {};
  comment = '';
  submitting = false;
  errorMessage = '';
  enviada: EvaluacionResponse | null = null;

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private http: HttpClient,
    private notification: NotificationService,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.solicitudId = Number(this.route.snapshot.paramMap.get('id'));
    this.cargar();
  }

  cargar(): void {
    if (!this.solicitudId) {
      this.loading = false;
      this.loadError = 'La solicitud indicada no es válida.';
      return;
    }
    this.loading = true;
    this.loadError = '';
    this.http.get<ResumenEvaluacion>(`${APP_API_BASE_URL}/evaluaciones/solicitud/${this.solicitudId}`).subscribe({
      next: (res) => {
        this.resumen = res;
        this.loading = false;
        this.cdr.detectChanges();
      },
      error: (err) => {
        this.loadError = extractValidationMessage(err, 'No se pudo cargar la solicitud.');
        this.loading = false;
        this.cdr.detectChanges();
      }
    });
  }

  get correoActual(): string {
    return localStorage.getItem('auth_user_email') || 'otra cuenta';
  }

  /** Cierra esta sesión y vuelve al login; tras entrar con el correo correcto regresa aquí. */
  cambiarCuenta(): void {
    const destino = `/app/requests/evaluation/${this.solicitudId}`;
    clearSession();
    saveReturnUrl(destino);
    this.router.navigate(['/login'], { queryParams: { returnUrl: destino }, replaceUrl: true });
  }

  setRating(key: Dimension, valor: number): void {
    this.ratings[key] = valor;
    this.errorMessage = '';
  }

  mostrado(key: Dimension): number {
    return this.hoverRating[key] || this.ratings[key];
  }

  get completas(): boolean {
    return this.dimensiones.every(d => this.ratings[d.key] > 0);
  }

  get promedio(): number {
    const vals = this.dimensiones.map(d => this.ratings[d.key]).filter(v => v > 0);
    return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 0;
  }

  promedioDe(ev: EvaluacionResponse): number {
    return (ev.estrellasServicio + ev.estrellasCalidad + ev.estrellasTiempo + ev.estrellasComunicacion) / 4;
  }

  valorDe(ev: EvaluacionResponse, key: Dimension): number {
    return key === 'servicio' ? ev.estrellasServicio : key === 'calidad' ? ev.estrellasCalidad : key === 'tiempo' ? ev.estrellasTiempo : ev.estrellasComunicacion;
  }

  submitEvaluation(): void {
    if (this.submitting) return;
    if (!this.completas) {
      this.errorMessage = 'Califica las cuatro categorías para enviar tu evaluación.';
      return;
    }
    this.submitting = true;
    this.errorMessage = '';
    this.notification.registrarEvaluacion({
      idSolicitud: this.solicitudId,
      estrellasServicio: this.ratings.servicio,
      estrellasCalidad: this.ratings.calidad,
      estrellasTiempo: this.ratings.tiempo,
      estrellasComunicacion: this.ratings.comunicacion,
      comentario: this.comment.trim()
    }).subscribe({
      next: (res) => {
        this.submitting = false;
        this.enviada = res;
        this.cdr.detectChanges();
      },
      error: (err) => {
        this.submitting = false;
        this.errorMessage = extractValidationMessage(err, 'No se pudo registrar la evaluación.');
        this.cdr.detectChanges();
      }
    });
  }

  fecha(f: string | null): string {
    return f ? new Date(f).toLocaleDateString('es-PE', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
  }

  irAlHistorial(): void {
    this.router.navigate(['/app/history']);
  }
}
