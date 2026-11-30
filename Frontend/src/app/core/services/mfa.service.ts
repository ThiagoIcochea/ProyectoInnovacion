import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import Swal from 'sweetalert2';
import { APP_API_BASE_URL, APP_STORAGE_KEYS } from '../constants/app.constants';

const swalBaseOptions = {
  iconColor: '#2563eb',
  buttonsStyling: false,
  customClass: {
    container: 'mfa-swal-container',
    popup: 'mfa-swal-popup',
    icon: 'mfa-swal-icon',
    title: 'mfa-swal-title',
    htmlContainer: 'mfa-swal-description',
    input: 'mfa-swal-input',
    actions: 'mfa-swal-actions',
    validationMessage: 'mfa-swal-validation',
    confirmButton: 'btn-primary',
    cancelButton: 'btn-secondary',
    denyButton: 'btn-secondary'
  }
};

export type MfaPurpose =
  'LOGIN' |
  'REGISTER_CLIENT' |
  'REGISTER_PROVIDER' |
  'PROFILE_UPDATE' |
  'PROVIDER_API_UPDATE' |
  'ADMIN_ACTION';

type MfaMethod = 'email' | 'sms' | 'whatsapp' | 'call';

@Injectable({ providedIn: 'root' })
export class MfaService {

  constructor(private http: HttpClient) {}

  startChallenge(email: string, purpose: MfaPurpose, method = 'email'): Promise<any> {
    return firstValueFrom(this.http.post(`${APP_API_BASE_URL}/auth/mfa/challenge`, {
      email,
      purpose,
      method
    }));
  }

  verifyChallenge(email: string, tempToken: string, code: string, purpose: MfaPurpose, method = 'email'): Promise<any> {
    return firstValueFrom(this.http.post(`${APP_API_BASE_URL}/auth/mfa/verify`, {
      email,
      tempToken,
      code,
      method,
      purpose
    }));
  }

  async requestActionToken(email: string, purpose: MfaPurpose, method?: MfaMethod | string): Promise<string> {
    let selectedMethod = await this.resolveMethod(method);
    let start: any;

    try {
      start = await this.startChallenge(email, purpose, selectedMethod);
    } catch (error) {
      if (selectedMethod === 'email') {
        throw error;
      }

      selectedMethod = 'email';
      start = await this.startChallenge(email, purpose, selectedMethod);
    }

    const channel = this.methodLabel(selectedMethod);
    const code = await this.promptForCode(channel, async () => {
      const refreshed = await this.startChallenge(email, purpose, selectedMethod);
      start = refreshed;
      return refreshed;
    });

    if (!code) {
      throw new Error('Verificacion multifactor cancelada.');
    }

    const verified: any = await this.verifyChallenge(email, start.tempToken, code, purpose, selectedMethod);

    if (!verified?.mfaActionToken) {
      throw new Error('No se pudo obtener la autorizacion multifactor.');
    }

    return verified.mfaActionToken;
  }

  private async resolveMethod(method?: MfaMethod | string): Promise<MfaMethod> {
    const normalized = String(method || '').trim().toLowerCase();

    if (this.isMethod(normalized)) {
      return normalized;
    }

    const selected = await this.promptForMethodSelection();

    if (!selected) {
      throw new Error('Verificacion multifactor cancelada.');
    }

    return this.normalizeMethod(selected);
  }

  private async promptForMethodSelection(): Promise<string | null> {
    const options: Array<[MfaMethod, string, string]> = [
      ['email', 'Correo', 'Llega en segundos a tu bandeja'],
      ['whatsapp', 'WhatsApp', 'Mensaje al número registrado'],
      ['sms', 'SMS', 'Mensaje de texto'],
      ['call', 'Llamada', 'Te dictamos el código']
    ];
    const { isConfirmed, value } = await Swal.fire({
      title: 'Verificación multifactor',
      html: `
        <p class="mfa-swal-lead">Elige por dónde quieres recibir tu código.</p>
        <div class="mfa-method-grid" role="radiogroup" aria-label="Canal de verificación">
          ${options.map(([key, label, hint], i) => `
            <label class="mfa-method-option">
              <input type="radio" name="mfa-method" value="${key}" ${i === 0 ? 'checked' : ''} />
              <span><strong>${label}</strong><small>${hint}</small></span>
            </label>`).join('')}
        </div>`,
      showCancelButton: true,
      confirmButtonText: 'Enviar código',
      cancelButtonText: 'Cancelar',
      allowOutsideClick: false,
      ...swalBaseOptions,
      preConfirm: () => (document.querySelector('input[name="mfa-method"]:checked') as HTMLInputElement | null)?.value || 'email'
    });

    if (!isConfirmed) {
      return null;
    }

    return String(value || 'email');
  }

  /** Seis casillas de un dígito: avance automático, retroceso, flechas y pegado del código completo. */
  private otpHtml(lead: string): string {
    const cells = Array.from({ length: 6 }, (_, i) =>
      `<input class="mfa-otp__cell" data-otp="${i}" inputmode="numeric" pattern="[0-9]*" maxlength="1" autocomplete="${i === 0 ? 'one-time-code' : 'off'}" aria-label="Dígito ${i + 1} de 6" />`
    ).join('');
    return `<p class="mfa-swal-lead">${lead}</p><div class="mfa-otp" role="group" aria-label="Código de 6 dígitos">${cells}</div>`;
  }

  private wireOtp(container: HTMLElement, onComplete: () => void): void {
    const cells = Array.from(container.querySelectorAll<HTMLInputElement>('.mfa-otp__cell'));
    const fill = (start: number, digits: string) => {
      digits.split('').forEach((d, k) => { if (cells[start + k]) cells[start + k].value = d; });
      const next = Math.min(start + digits.length, cells.length - 1);
      cells[next].focus();
      cells.forEach(c => c.classList.toggle('is-filled', !!c.value));
      if (cells.every(c => c.value)) onComplete();
    };
    cells.forEach((cell, i) => {
      cell.addEventListener('input', () => {
        const digits = cell.value.replace(/\D/g, '');
        cell.value = '';
        if (digits) fill(i, digits.slice(0, cells.length - i));
        cell.classList.toggle('is-filled', !!cell.value);
        Swal.resetValidationMessage();
      });
      cell.addEventListener('keydown', (ev: KeyboardEvent) => {
        if (ev.key === 'Backspace' && !cell.value && i > 0) { cells[i - 1].value = ''; cells[i - 1].classList.remove('is-filled'); cells[i - 1].focus(); ev.preventDefault(); }
        if (ev.key === 'ArrowLeft' && i > 0) { cells[i - 1].focus(); ev.preventDefault(); }
        if (ev.key === 'ArrowRight' && i < cells.length - 1) { cells[i + 1].focus(); ev.preventDefault(); }
        if (ev.key === 'Enter') { Swal.clickConfirm(); }
      });
      cell.addEventListener('paste', (ev: ClipboardEvent) => {
        const digits = (ev.clipboardData?.getData('text') || '').replace(/\D/g, '');
        if (digits) { ev.preventDefault(); fill(i, digits.slice(0, cells.length - i)); }
      });
      cell.addEventListener('focus', () => cell.select());
    });
    setTimeout(() => cells[0]?.focus(), 60);
  }

  private async promptForCode(channel: string, resendChallenge?: () => Promise<any>): Promise<string> {
    const prompt = async (resending = false): Promise<string> => {
      const { isConfirmed, isDenied, value } = await Swal.fire({
        title: resending ? 'Código reenviado' : 'Ingresa tu código',
        html: this.otpHtml(resending
          ? `Te enviamos un nuevo código por ${channel}.`
          : `Escribe el código de 6 dígitos que enviamos por ${channel}.`),
        showDenyButton: true,
        showCancelButton: true,
        confirmButtonText: 'Verificar',
        denyButtonText: 'Reenviar código',
        cancelButtonText: 'Cancelar',
        allowOutsideClick: false,
        ...swalBaseOptions,
        didOpen: (popup) => this.wireOtp(popup, () => setTimeout(() => Swal.clickConfirm(), 120)),
        preConfirm: () => {
          const code = Array.from(document.querySelectorAll<HTMLInputElement>('.mfa-otp__cell')).map(c => c.value).join('');
          if (code.length !== 6) {
            Swal.showValidationMessage('Completa los 6 dígitos.');
            return false;
          }
          return code;
        }
      });

      if (isDenied) {
        if (resendChallenge) {
          try {
            await resendChallenge();
            return prompt(true);
          } catch (error: any) {
            await Swal.fire({
              icon: 'warning',
              title: 'No se pudo reenviar',
              text: error?.message || 'No se pudo reintentar el envío del código.',
              ...swalBaseOptions
            });
          }
        }

        return '';
      }

      if (!isConfirmed) {
        return '';
      }

      return String(value || '').replace(/\D/g, '').slice(0, 6);
    };

    return prompt(false);
  }

  private normalizeMethod(value: string | null | undefined): MfaMethod {
    const normalized = String(value || '').trim().toLowerCase();

    if (normalized === 'correo' || normalized === 'email') {
      return 'email';
    }

    if (normalized === 'llamada' || normalized === 'call') {
      return 'call';
    }

    if (this.isMethod(normalized)) {
      return normalized;
    }

    return 'email';
  }

  private isMethod(value: string): value is MfaMethod {
    return ['email', 'sms', 'whatsapp', 'call'].includes(value);
  }

  private methodLabel(method: MfaMethod): string {
    const labels: Record<MfaMethod, string> = {
      email: 'correo',
      sms: 'SMS',
      whatsapp: 'WhatsApp',
      call: 'llamada'
    };

    return labels[method];
  }

  authHeaders(extra?: Record<string, string>): HttpHeaders {
    return new HttpHeaders({
      Authorization: `Bearer ${localStorage.getItem(APP_STORAGE_KEYS.token)}`,
      ...(extra || {})
    });
  }
}
