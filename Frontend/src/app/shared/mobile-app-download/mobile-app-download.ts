import { CommonModule } from '@angular/common';
import { ChangeDetectorRef, Component, Input, OnInit } from '@angular/core';
import { MOBILE_APP_RELEASE } from '../../core/constants/app.constants';

interface ReleaseInfo {
  version: string;
  apkUrl: string;
  fileName: string;
  sizeLabel: string;
  publishedAt: string | null;
}

const CACHE_KEY = 'nethink_mobile_release';
const CACHE_TTL_MS = 10 * 60 * 1000;

/**
 * Descarga del APK Android de Nethink B2B (app móvil en ProyectoIntegradorII).
 * Consulta el último release de GitHub y enlaza su asset .apk; mientras carga
 * (o si la API falla) el botón apunta a la página /releases/latest.
 * `card`: bloque completo para la pantalla de acceso. `compact`: fila del sidebar.
 */
@Component({
  selector: 'app-mobile-app-download',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './mobile-app-download.html',
  styleUrl: './mobile-app-download.scss'
})
export class MobileAppDownloadComponent implements OnInit {
  @Input() variant: 'card' | 'compact' = 'card';

  readonly minAndroid = MOBILE_APP_RELEASE.minAndroid;
  release: ReleaseInfo | null = null;
  loading = true;

  constructor(private cdr: ChangeDetectorRef) {}

  get href(): string {
    return this.release?.apkUrl || MOBILE_APP_RELEASE.latestPage;
  }

  ngOnInit(): void {
    const cached = this.readCache();
    if (cached) {
      this.release = cached;
      this.loading = false;
      return;
    }
    void this.fetchLatest();
  }

  /** fetch nativo a propósito: el AuthInterceptor de HttpClient adjuntaría el JWT de la app a api.github.com. */
  private async fetchLatest(): Promise<void> {
    try {
      const res = await fetch(MOBILE_APP_RELEASE.latestApi, { headers: { Accept: 'application/vnd.github+json' } });
      if (!res.ok) throw new Error(String(res.status));
      const data = await res.json();
      const apk = (data?.assets || []).find((a: any) => String(a?.name || '').toLowerCase().endsWith('.apk'));
      if (apk?.browser_download_url) {
        this.release = {
          version: String(data.tag_name || data.name || '').replace(/^[^\d]*/, '') || String(data.tag_name || ''),
          apkUrl: apk.browser_download_url,
          fileName: apk.name,
          sizeLabel: this.formatSize(Number(apk.size) || 0),
          publishedAt: data.published_at
            ? new Date(data.published_at).toLocaleDateString('es-PE', { day: 'numeric', month: 'short', year: 'numeric' })
            : null
        };
        this.writeCache(this.release);
      }
    } catch {
      // Sin datos del release: el botón sigue llevando a /releases/latest.
    } finally {
      this.loading = false;
      this.cdr.detectChanges();
    }
  }

  private formatSize(bytes: number): string {
    if (!bytes) return '';
    return `${Math.round(bytes / (1024 * 1024))} MB`;
  }

  private readCache(): ReleaseInfo | null {
    try {
      const raw = sessionStorage.getItem(CACHE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return Date.now() - parsed.at < CACHE_TTL_MS ? parsed.release : null;
    } catch {
      return null;
    }
  }

  private writeCache(release: ReleaseInfo): void {
    try {
      sessionStorage.setItem(CACHE_KEY, JSON.stringify({ at: Date.now(), release }));
    } catch {
      /* almacenamiento no disponible */
    }
  }
}
