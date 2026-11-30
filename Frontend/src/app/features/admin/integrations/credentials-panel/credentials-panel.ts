// Backend touchpoint: /api/config/integraciones — credenciales de Resend y Cloudinary (valores enmascarados).
import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { ChangeDetectorRef, Component, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { APP_API_BASE_URL } from '../../../../core/constants/app.constants';
import { MfaService } from '../../../../core/services/mfa.service';
import { extractValidationMessage } from '../../../../core/utils/form-validation';

type Origen = 'BD' | 'ENTORNO' | 'SIN_CONFIGURAR';
type GrupoId = 'email' | 'cloudinary';

interface Campo {
  clave: string;
  etiqueta: string;
  secreto: boolean;
  opcional: boolean;
  origen: Origen;
  valor: string;
}

interface Grupo {
  configurado: boolean;
  campos: Campo[];
  remitentePorDefecto?: string;
}

interface GrupoVista {
  id: GrupoId;
  titulo: string;
  proveedor: string;
  descripcion: string;
  endpoint: 'correo' | 'cloudinary';
  data: Grupo | null;
  draft: Record<string, string>;
  saving: boolean;
  testing: boolean;
  feedback: { tipo: 'ok' | 'error'; texto: string } | null;
}

@Component({
  selector: 'app-credentials-panel',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './credentials-panel.html',
  styleUrl: './credentials-panel.scss'
})
export class CredentialsPanelComponent implements OnInit {
  private readonly api = `${APP_API_BASE_URL}/config/integraciones`;

  loading = true;
  loadError = '';

  grupos: GrupoVista[] = [
    {
      id: 'email',
      titulo: 'Correo transaccional',
      proveedor: 'Resend',
      descripcion: 'Envía códigos MFA, confirmaciones de solicitud, reclamos y alertas.',
      endpoint: 'correo',
      data: null, draft: {}, saving: false, testing: false, feedback: null
    },
    {
      id: 'cloudinary',
      titulo: 'Archivos e imágenes',
      proveedor: 'Cloudinary',
      descripcion: 'Guarda fotos de producto, comprobantes de pago, evidencias y fotos de perfil.',
      endpoint: 'cloudinary',
      data: null, draft: {}, saving: false, testing: false, feedback: null
    }
  ];

  constructor(
    private http: HttpClient,
    private cdr: ChangeDetectorRef,
    private mfaService: MfaService
  ) {}

  ngOnInit(): void {
    this.cargar();
  }

  cargar(): void {
    this.loading = true;
    this.loadError = '';
    this.http.get<Record<GrupoId, Grupo>>(this.api).subscribe({
      next: (res) => {
        for (const g of this.grupos) {
          g.data = res?.[g.id] ?? null;
          g.draft = this.draftInicial(g.data);
        }
        this.loading = false;
        this.cdr.detectChanges();
      },
      error: (err) => {
        this.loadError = extractValidationMessage(err, 'No se pudo cargar la configuración de correo y archivos.');
        this.loading = false;
        this.cdr.detectChanges();
      }
    });
  }

  private draftInicial(data: Grupo | null): Record<string, string> {
    const draft: Record<string, string> = {};
    for (const c of data?.campos ?? []) {
      // Los secretos nunca se precargan: vacío significa "mantener el actual".
      draft[c.clave] = c.secreto ? '' : c.valor;
    }
    return draft;
  }

  cambios(g: GrupoVista): Record<string, string> {
    const body: Record<string, string> = {};
    for (const c of g.data?.campos ?? []) {
      const v = (g.draft[c.clave] ?? '').trim();
      if (!v) continue;
      if (!c.secreto && v === c.valor) continue;
      body[c.clave] = v;
    }
    return body;
  }

  tieneCambios(g: GrupoVista): boolean {
    return Object.keys(this.cambios(g)).length > 0;
  }

  descartar(g: GrupoVista): void {
    g.draft = this.draftInicial(g.data);
    g.feedback = null;
  }

  async guardar(g: GrupoVista): Promise<void> {
    if (g.saving || !this.tieneCambios(g)) return;
    g.feedback = null;

    const token = await this.pedirMfa(g);
    if (!token) return;

    g.saving = true;
    this.cdr.detectChanges();
    this.http.put<{ message: string }>(`${this.api}/${g.endpoint}`, this.cambios(g), {
      headers: { 'X-MFA-Authorization': token }
    }).subscribe({
      next: (res) => {
        g.saving = false;
        g.feedback = { tipo: 'ok', texto: res?.message || 'Cambios guardados.' };
        this.recargarGrupo(g);
      },
      error: (err) => {
        g.saving = false;
        g.feedback = { tipo: 'error', texto: extractValidationMessage(err, 'No se pudo guardar.') };
        this.cdr.detectChanges();
      }
    });
  }

  probar(g: GrupoVista): void {
    if (g.testing) return;
    g.testing = true;
    g.feedback = null;
    this.http.post<{ message: string }>(`${this.api}/${g.endpoint}/probar`, {}).subscribe({
      next: (res) => {
        g.testing = false;
        g.feedback = { tipo: 'ok', texto: res?.message || 'Conexión correcta.' };
        this.cdr.detectChanges();
      },
      error: (err) => {
        g.testing = false;
        g.feedback = { tipo: 'error', texto: extractValidationMessage(err, 'La conexión falló.') };
        this.cdr.detectChanges();
      }
    });
  }

  origenTexto(origen: Origen): string {
    return origen === 'BD' ? 'Panel' : origen === 'ENTORNO' ? 'Render' : 'Sin configurar';
  }

  placeholder(g: GrupoVista, c: Campo): string {
    if (c.secreto) return c.valor || 'Pega el valor';
    if (c.clave === 'RESEND_FROM') return g.data?.remitentePorDefecto || 'Nombre <correo@dominio.com>';
    return 'Ingresa el valor';
  }

  trackCampo = (_: number, c: Campo) => c.clave;

  private recargarGrupo(g: GrupoVista): void {
    this.http.get<Record<GrupoId, Grupo>>(this.api).subscribe({
      next: (res) => {
        g.data = res?.[g.id] ?? g.data;
        g.draft = this.draftInicial(g.data);
        this.cdr.detectChanges();
      },
      error: () => this.cdr.detectChanges()
    });
  }

  private async pedirMfa(g: GrupoVista): Promise<string | null> {
    const email = localStorage.getItem('auth_user_email') || '';
    if (!email) {
      g.feedback = { tipo: 'error', texto: 'No se encontró el correo del administrador. Vuelve a iniciar sesión.' };
      return null;
    }
    try {
      return await this.mfaService.requestActionToken(email, 'ADMIN_ACTION');
    } catch (error: any) {
      if (error?.message && !String(error.message).includes('cancelada')) {
        g.feedback = { tipo: 'error', texto: error.message };
      }
      this.cdr.detectChanges();
      return null;
    }
  }
}
