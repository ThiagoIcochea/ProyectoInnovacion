import { CommonModule } from '@angular/common';

import {
  ChangeDetectorRef,
  Component,
  OnInit
} from '@angular/core';

import {
  HttpClient,
  HttpClientModule,
  HttpHeaders
} from '@angular/common/http';

import { FormsModule } from '@angular/forms';
import { APP_API_BASE_URL } from '../../../core/constants/app.constants';

@Component({
  selector: 'app-admin-rfqs',
  standalone: true,
  imports: [
    CommonModule,
    HttpClientModule,
    FormsModule
  ],
  templateUrl: './rfqs.html',
  styleUrl: './rfqs.scss'
})
export class AdminRfqsComponent
implements OnInit {

  private API_URL =
    `${APP_API_BASE_URL}/solicitudes/admin/listar`;

  rfqs: any[] = [];

  filteredRfqs: any[] = [];

  search: string = '';

  loading = true;

  readonly skeletonRows =
    Array.from({ length: 5 });

  constructor(
    private http: HttpClient,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {

    this.listarRfqs();
  }

  private headers(): HttpHeaders {

    return new HttpHeaders({

      Authorization:
        `Bearer ${localStorage.getItem('token')}`

    });
  }

  listarRfqs(): void {

    this.loading = true;

    this.http.get<any[]>(
      this.API_URL,
      {
        headers: this.headers()
      }
    )
    .subscribe({

      next: (data) => {

        this.rfqs = data;

        this.filteredRfqs = [...data];

        this.filtrarRfqs();

        this.loading = false;

        this.cdr.detectChanges();
      },

      error: (err) => {

        console.error(err);

        this.rfqs = [];

        this.filteredRfqs = [];

        this.loading = false;

        this.cdr.detectChanges();
      }

    });
  }

  filtrarRfqs(): void {

    const s =
      this.search.toLowerCase();

    this.filteredRfqs =
      this.rfqs.filter(rfq =>

        rfq?.idSolicitud
          ?.toString()
          .includes(s)

        ||

        rfq?.nombreCliente
          ?.toLowerCase()
          .includes(s)

        ||

        rfq?.nombreProveedor
          ?.toLowerCase()
          .includes(s)

        ||

        rfq?.nombreEmpresa
          ?.toLowerCase()
          .includes(s)

        ||

        rfq?.estado
          ?.toLowerCase()
          .includes(s)
      );

    this.cdr.detectChanges();
  }

  getTotalRfqs(): number {

    return this.filteredRfqs.length;
  }

  getPagadas(): number {

    return this.filteredRfqs.filter(
      r =>

        r.estado?.toUpperCase() === 'PAGADA'
        ||

        r.estado?.toUpperCase() === 'COMPLETADA'
    ).length;
  }

  getPendientes(): number {

    return this.filteredRfqs.filter(
      r =>

        r.estado?.toUpperCase() === 'PAGO_PENDIENTE'
        ||

        r.estado?.toUpperCase() === 'PAGO_VALIDANDO'
    ).length;
  }

  getCanceladas(): number {

    return this.filteredRfqs.filter(
      r =>
        r.estado?.toUpperCase() === 'CANCELADA'
    ).length;
  }

  codigoRfq(rfq: any): string {
    if (rfq?.codigo) return rfq.codigo;
    const anio = rfq?.fechaCreacion ? new Date(rfq.fechaCreacion).getFullYear() : new Date().getFullYear();
    return `RFQ-${anio}-${String(rfq?.idSolicitud ?? 0).padStart(4, '0')}`;
  }

  formatearMonto(valor: any): string {
    const n = Number(valor);
    if (!isFinite(n) || n <= 0) return '—';
    return 'S/ ' + n.toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  private normalizarEstado(estado: string): string {
    return (estado || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toUpperCase().replace(/\s+/g, '_');
  }

  tonoEstado(estado: string): string {
    const e = this.normalizarEstado(estado);
    if (['PAGADA', 'PAGADO', 'COMPLETADA', 'ENTREGADA', 'ENTREGADO', 'CONFIRMADA', 'ACEPTADA', 'PEDIDO_APROBADO'].includes(e)) return 'success';
    if (['PAGO_PENDIENTE', 'PAGO_VALIDANDO', 'VALIDANDO_PAGO', 'COTIZADA', 'ESPERANDO_ENVIO', 'CREADA'].includes(e)) return 'warning';
    if (['CANCELADA', 'RECHAZADA', 'NO_ENTREGADA', 'PEDIDO_RECHAZADO', 'VENCIDA', 'EN_RECLAMO', 'RECLAMO_ABIERTO', 'RECLAMO_EN_REVISION'].includes(e)) return 'danger';
    if (['EN_PREPARACION', 'EN_CAMINO'].includes(e)) return 'info';
    return 'neutral';
  }

  formatearEstado(
    estado: string
  ): string {

    switch (estado) {
      case 'CREADA':
        return 'Creada';
      case 'COTIZADA':
        return 'Cotizada';
      case 'ACEPTADA':
        return 'Aceptada';
      case 'RECHAZADA':
        return 'Rechazada';
      case 'CONFIRMADA':
        return 'Confirmada';
      case 'EN_PREPARACION':
        return 'En preparación';
      case 'ESPERANDO_ENVIO':
        return 'Esperando envío';
      case 'NO_ENTREGADA':
        return 'No entregada';
      case 'PEDIDO_APROBADO':
        return 'Pedido aprobado';
      case 'PEDIDO_RECHAZADO':
        return 'Pedido rechazado';
      case 'EN_RECLAMO':
      case 'RECLAMO_ABIERTO':
        return 'En reclamo';
      case 'RECLAMO_EN_REVISION':
        return 'Reclamo en revisión';
      case 'VENCIDA':
        return 'Vencida';

      case 'PAGO_PENDIENTE':
        return 'Pago pendiente';

      case 'PAGO_VALIDANDO':
        return 'Validando pago';

      case 'PAGADA':
        return 'Pagada';

      case 'EN_CAMINO':
        return 'En camino';

      case 'ENTREGADA':
        return 'Entregada';

      case 'CANCELADA':
        return 'Cancelada';

      case 'COMPLETADA':
        return 'Completada';

      default:
        return (estado || '—').replace(/_/g, ' ').toLowerCase().replace(/^./, c => c.toUpperCase());
    }
  }

  formatearFecha(
    fecha: string
  ): string {

    return new Date(fecha)
      .toLocaleDateString('es-PE');
  }
}
