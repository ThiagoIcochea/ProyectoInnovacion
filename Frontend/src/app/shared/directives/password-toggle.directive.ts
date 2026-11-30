import { AfterViewInit, Directive, ElementRef, OnDestroy, Renderer2 } from '@angular/core';

/**
 * Añade un botón de "ojo" para mostrar / ocultar la contraseña.
 * Uso: <input type="password" appPasswordToggle />
 */
@Directive({
  selector: 'input[appPasswordToggle]',
  standalone: true
})
export class PasswordToggleDirective implements AfterViewInit, OnDestroy {
  private button?: HTMLButtonElement;
  private unlisten?: () => void;
  private visible = false;

  private readonly eyeOpen =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>';
  private readonly eyeClosed =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 3l18 18M10.6 10.6a2 2 0 0 0 2.8 2.8M9.9 5.2A9.7 9.7 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3.2 4.1M6.1 6.1C3.6 7.8 2 12 2 12s3.6 7 10 7a9.6 9.6 0 0 0 4.2-.9" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  constructor(private el: ElementRef<HTMLInputElement>, private r: Renderer2) {}

  ngAfterViewInit(): void {
    const input = this.el.nativeElement;
    const parent = input.parentNode;
    if (!parent) return;

    const wrap = this.r.createElement('span') as HTMLSpanElement;
    this.r.addClass(wrap, 'pw-field');
    this.r.insertBefore(parent, wrap, input);
    this.r.appendChild(wrap, input);

    const btn = this.r.createElement('button') as HTMLButtonElement;
    btn.type = 'button';
    this.r.addClass(btn, 'pw-field__toggle');
    this.render(btn);
    this.r.appendChild(wrap, btn);
    this.button = btn;

    this.unlisten = this.r.listen(btn, 'click', () => {
      this.visible = !this.visible;
      input.type = this.visible ? 'text' : 'password';
      this.render(btn);
      input.focus({ preventScroll: true });
    });
  }

  private render(btn: HTMLButtonElement): void {
    btn.innerHTML = this.visible ? this.eyeClosed : this.eyeOpen;
    const label = this.visible ? 'Ocultar contraseña' : 'Mostrar contraseña';
    btn.setAttribute('aria-label', label);
    btn.title = label;
    btn.setAttribute('aria-pressed', String(this.visible));
  }

  ngOnDestroy(): void {
    this.unlisten?.();
  }
}
