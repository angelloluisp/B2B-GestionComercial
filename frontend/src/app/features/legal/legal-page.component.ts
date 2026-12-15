import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { map } from 'rxjs';
import { BUSINESS } from '../landing/landing-config';
import { BrandLogoComponent } from '../landing/brand-logo.component';
import { LEGAL_DOCS } from './legal-content';

@Component({
  selector: 'app-legal-page',
  standalone: true,
  imports: [RouterLink, BrandLogoComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="min-h-screen bg-slate-50 font-sans text-slate-800">
      <header class="bg-white border-b border-slate-200">
        <div class="max-w-3xl mx-auto px-4 h-16 flex items-center justify-between">
          <a routerLink="/" class="flex items-center gap-2.5">
            <app-brand-logo [size]="36" />
            <span class="text-sm font-extrabold text-slate-900">{{ business.name }}</span>
          </a>
          <a routerLink="/" class="text-xs font-semibold text-brand-700 hover:text-brand-900"
            >&larr; Volver al inicio</a
          >
        </div>
      </header>

      <main class="max-w-3xl mx-auto px-4 py-10">
        <article class="bg-white rounded-2xl border border-slate-200 p-6 sm:p-10 shadow-2xs">
          <h1 class="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
            {{ doc().title }}
          </h1>
          <p class="text-xs text-slate-400 mt-2">
            Última actualización: {{ business.lastLegalUpdate }}
          </p>
          <p class="mt-5 text-sm text-slate-600 leading-relaxed">{{ doc().intro }}</p>

          @for (section of doc().sections; track section.title) {
            <section class="mt-7">
              <h2 class="text-base font-bold text-brand-900">{{ section.title }}</h2>
              @for (p of section.paragraphs; track p) {
                <p class="mt-2 text-sm text-slate-600 leading-relaxed">{{ p }}</p>
              }
            </section>
          }
        </article>

        <nav class="mt-6 flex flex-wrap justify-center gap-x-5 gap-y-2 text-xs font-semibold">
          <a routerLink="/terminos" class="text-slate-500 hover:text-brand-700"
            >Términos y Condiciones</a
          >
          <a routerLink="/privacidad" class="text-slate-500 hover:text-brand-700"
            >Política de Privacidad</a
          >
          <a routerLink="/cookies" class="text-slate-500 hover:text-brand-700">Cookies</a>
        </nav>
      </main>
    </div>
  `,
})
export class LegalPageComponent {
  readonly business = BUSINESS;
  private readonly route = inject(ActivatedRoute);
  private readonly key = toSignal(this.route.data.pipe(map((d) => d['doc'] as string)), {
    initialValue: 'terminos',
  });
  readonly doc = computed(() => LEGAL_DOCS[this.key()] ?? LEGAL_DOCS['terminos']);
}
