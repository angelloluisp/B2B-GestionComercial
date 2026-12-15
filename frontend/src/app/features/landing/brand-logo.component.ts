import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/** Logo de la marca: moto taxi sobre fondo esmeralda */
@Component({
  selector: 'app-brand-logo',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <svg
      [attr.width]="size()"
      [attr.height]="size()"
      viewBox="0 0 48 48"
      role="img"
      aria-label="Moto taxi"
      xmlns="http://www.w3.org/2000/svg"
    >
      <rect width="48" height="48" rx="12" fill="#064e3b" />
      <!-- Toldo -->
      <path d="M12 21c0-5 4-9 9-9h9c3 0 5 2 5 5v4H12z" fill="#34d399" />
      <path d="M12 21h23" stroke="#a7f3d0" stroke-width="1.5" />
      <!-- Parantes y cabina -->
      <path d="M14 21v8M32 21v8" stroke="#ecfdf5" stroke-width="2" stroke-linecap="round" />
      <path d="M12 29h25c0 3-2 5-5 5H17c-3 0-5-2-5-5z" fill="#ecfdf5" />
      <!-- Frente / manubrio -->
      <path d="M36 21l5 8h-5" stroke="#ecfdf5" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" fill="none" />
      <!-- Ruedas -->
      <circle cx="37.5" cy="35.5" r="4" fill="#022c22" stroke="#34d399" stroke-width="2" />
      <circle cx="15" cy="35.5" r="4" fill="#022c22" stroke="#34d399" stroke-width="2" />
      <circle cx="26" cy="35.5" r="4" fill="#022c22" stroke="#34d399" stroke-width="2" />
    </svg>
  `,
})
export class BrandLogoComponent {
  readonly size = input(40);
}
