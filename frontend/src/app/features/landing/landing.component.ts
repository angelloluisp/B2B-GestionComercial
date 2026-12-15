import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  OnInit,
  computed,
  viewChild,
  inject,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { timer, forkJoin } from 'rxjs';
import { WebQuotesApiService } from '../../core/api/web-quotes-api.service';
import type { FeaturedProduct } from '../../core/models/web-quote.model';
import { BrandLogoComponent } from './brand-logo.component';
import { BUSINESS, LIMA_DISTRICTS, OTHER_DISTRICT, SLIDES } from './landing-config';

interface CartLine {
  productId?: string;
  name: string;
  quantity: number;
}

type FormState = 'idle' | 'sending' | 'done';

@Component({
  selector: 'app-landing',
  standalone: true,
  imports: [FormsModule, RouterLink, BrandLogoComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="min-h-screen bg-white font-sans text-slate-800 antialiased">
      <!-- HEADER -->
      <header class="sticky top-0 z-30 bg-white/90 backdrop-blur border-b border-slate-200">
        <div class="max-w-6xl mx-auto px-4 h-16 flex items-center justify-between">
          <a href="#inicio" class="flex items-center gap-2.5">
            <app-brand-logo [size]="38" />
            <span class="text-sm sm:text-base font-extrabold tracking-tight text-slate-900">{{
              business.name
            }}</span>
          </a>
          <nav class="hidden md:flex items-center gap-6 text-sm font-semibold text-slate-600">
            <a href="#productos" class="hover:text-brand-700">Productos</a>
            <a href="#beneficios" class="hover:text-brand-700">Por qué elegirnos</a>
            <a href="#cotizar" class="hover:text-brand-700">Cotizar</a>
          </nav>
          <div class="flex items-center gap-2">
            <a
              routerLink="/login"
              class="hidden sm:inline text-xs font-semibold text-slate-500 hover:text-brand-700 px-2"
              >Acceso personal</a
            >
            <a
              href="#cotizar"
              class="text-xs sm:text-sm font-bold bg-brand-700 hover:bg-brand-800 text-white px-4 py-2 rounded-xl transition-colors"
              >Cotizar ahora</a
            >
          </div>
        </div>
      </header>

      <!-- HERO -->
      <section id="inicio" class="relative overflow-hidden bg-gradient-to-br from-brand-950 via-brand-900 to-brand-700 text-white">
        <div class="absolute -right-24 -top-24 w-96 h-96 rounded-full bg-brand-500/20 blur-3xl"></div>
        <div class="max-w-6xl mx-auto px-4 py-10 sm:py-24 grid grid-cols-1 md:grid-cols-2 gap-8 md:gap-10 items-center relative">
          <div class="min-w-0">
            <span class="inline-block text-[11px] font-mono font-bold tracking-widest uppercase text-brand-300 bg-white/10 px-3 py-1 rounded-full"
              >Repuestos para moto taxi TVS King</span
            >
            <h1 class="mt-4 sm:mt-5 text-3xl sm:text-5xl font-extrabold tracking-tight leading-tight">
              Los repuestos que tu negocio necesita, <span class="text-brand-300">al mejor precio.</span>
            </h1>
            <p class="mt-5 text-base text-brand-100/90 max-w-lg leading-relaxed">
              Elige los productos, déjanos tus datos y un asesor te enviará una cotización
              personalizada. Sin compromiso.
            </p>
            <div class="mt-8 flex flex-wrap gap-3">
              <a
                href="#cotizar"
                class="bg-white text-brand-900 font-bold text-sm px-6 py-3 rounded-xl hover:bg-brand-50 transition-colors"
                >Solicitar cotización</a
              >
              <a
                href="#productos"
                class="border border-white/30 text-white font-semibold text-sm px-6 py-3 rounded-xl hover:bg-white/10 transition-colors"
                >Ver productos</a
              >
            </div>
          </div>
          <!-- SLIDER DE REPUESTOS TVS -->
          <div
            class="relative min-w-0"
            (mouseenter)="paused.set(true)"
            (mouseleave)="paused.set(false)"
            role="region"
            aria-roledescription="carrusel"
            aria-label="Repuestos para moto taxi TVS King"
          >
            <div class="relative overflow-hidden rounded-[2rem] bg-white shadow-2xl">
              <div
                class="flex transition-transform duration-700 ease-out"
                [style.transform]="'translateX(-' + slide() * 100 + '%)'"
              >
                @for (s of slides; track s.title; let i = $index) {
                  <div class="w-full shrink-0" [attr.aria-hidden]="i !== slide()">
                    <div class="aspect-[4/3] bg-brand-50">
                      <img [src]="s.image" [alt]="s.title" class="w-full h-full object-cover" [attr.loading]="i === 0 ? 'eager' : 'lazy'" />
                    </div>
                    <div class="p-4 sm:p-6 flex items-end justify-between gap-3 sm:gap-4">
                      <div class="min-w-0">
                        <span class="text-[10px] font-mono font-bold uppercase tracking-widest text-brand-700">{{ s.tag }} · TVS King</span>
                        <h3 class="mt-1 text-lg font-extrabold text-slate-900 leading-tight">{{ s.title }}</h3>
                        <p class="mt-1 text-xs text-slate-500">{{ s.text }}</p>
                      </div>
                      <button type="button" (click)="quoteSlide(s.quoteName)" class="shrink-0 text-xs font-bold bg-brand-700 hover:bg-brand-800 text-white px-4 py-2.5 rounded-xl cursor-pointer">Cotizar</button>
                    </div>
                  </div>
                }
              </div>

              <button type="button" (click)="go(slide() - 1)" aria-label="Anterior" class="absolute left-2 sm:left-3 top-[28%] w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-white/90 text-brand-900 shadow hover:bg-white flex items-center justify-center cursor-pointer">‹</button>
              <button type="button" (click)="go(slide() + 1)" aria-label="Siguiente" class="absolute right-2 sm:right-3 top-[28%] w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-white/90 text-brand-900 shadow hover:bg-white flex items-center justify-center cursor-pointer">›</button>
            </div>

            <div class="mt-4 flex justify-center gap-2">
              @for (s of slides; track s.title; let i = $index) {
                <button type="button" (click)="go(i)" [attr.aria-label]="'Ir a ' + s.title"
                  class="h-2 rounded-full transition-all cursor-pointer"
                  [class]="i === slide() ? 'w-8 bg-brand-300' : 'w-2 bg-white/40 hover:bg-white/70'"></button>
              }
            </div>
          </div>
        </div>
      </section>

      <!-- PRODUCTOS -->
      <section id="productos" class="max-w-6xl mx-auto px-4 py-16">
        <div class="text-center max-w-xl mx-auto">
          <h2 class="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
            Productos destacados
          </h2>
          <p class="mt-2 text-sm text-slate-500">
            Lo más pedido por nuestros clientes. Agrégalo a tu cotización con un clic.
          </p>
        </div>

        @if (loadingProducts()) {
          <div class="mt-10 grid grid-cols-2 lg:grid-cols-4 gap-4">
            @for (n of skeletons; track n) {
              <div class="h-52 rounded-2xl bg-slate-100 animate-pulse"></div>
            }
          </div>
        } @else if (products().length === 0) {
          <p class="mt-10 text-center text-sm text-slate-400">
            Escríbenos lo que necesitas en el formulario y te cotizamos.
          </p>
        } @else {
          <div
            class="relative mt-10"
            (mouseenter)="productsPaused.set(true)"
            (mouseleave)="productsPaused.set(false)"
            (touchstart)="productsPaused.set(true)"
            role="region"
            aria-roledescription="carrusel"
            aria-label="Productos destacados"
          >
            <button type="button" (click)="scrollProducts(-1)" aria-label="Anterior"
              class="absolute -left-2 sm:-left-5 top-1/2 -translate-y-1/2 z-10 w-10 h-10 rounded-full bg-white border border-slate-200 shadow-lg text-brand-800 text-xl hover:bg-brand-50 flex items-center justify-center cursor-pointer">‹</button>
            <button type="button" (click)="scrollProducts(1)" aria-label="Siguiente"
              class="absolute -right-2 sm:-right-5 top-1/2 -translate-y-1/2 z-10 w-10 h-10 rounded-full bg-white border border-slate-200 shadow-lg text-brand-800 text-xl hover:bg-brand-50 flex items-center justify-center cursor-pointer">›</button>

            <div #track class="flex gap-4 overflow-x-auto snap-x snap-mandatory scroll-smooth pb-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              @for (p of products(); track p.id) {
                <article
                  class="group snap-start shrink-0 w-[70%] sm:w-[calc(50%-0.5rem)] lg:w-[calc(25%-0.75rem)] bg-white rounded-2xl border border-slate-200 overflow-hidden hover:border-brand-400 hover:shadow-lg transition-all flex flex-col"
                >
                  <div class="aspect-[4/3] bg-slate-50 flex items-center justify-center overflow-hidden">
                    @if (p.imageUrl) {
                      <img
                        [src]="p.imageUrl"
                        [alt]="p.name"
                        loading="lazy"
                        class="w-full h-full object-cover group-hover:scale-105 transition-transform"
                      />
                    } @else {
                      <span class="text-4xl font-extrabold text-brand-200">{{ p.category.charAt(0) }}</span>
                    }
                  </div>
                  <div class="p-3.5 flex-1 flex flex-col">
                    <span class="text-[10px] font-mono font-bold uppercase tracking-wider text-brand-700">{{ p.category }}</span>
                    <h3 class="mt-1 text-sm font-bold text-slate-900 leading-snug line-clamp-2 min-h-[2.5rem]">{{ p.name }}</h3>
                    <span class="text-xs text-slate-400 mt-0.5 mb-3">{{ p.brand }}</span>
                    <button
                      type="button"
                      (click)="addProduct(p)"
                      class="mt-auto pt-0 w-full text-xs font-bold rounded-lg py-2 transition-colors cursor-pointer"
                      [class]="
                        inCart(p.id)
                          ? 'bg-brand-50 text-brand-800 border border-brand-200'
                          : 'bg-brand-700 hover:bg-brand-800 text-white'
                      "
                    >
                      {{ inCart(p.id) ? '✓ En tu cotización' : '+ Cotizar' }}
                    </button>
                  </div>
                </article>
              }
            </div>
          </div>
        }
      </section>

      <!-- POR QUÉ ELEGIRNOS -->
      <section id="beneficios" class="relative overflow-hidden bg-gradient-to-br from-brand-950 via-brand-900 to-brand-800 text-white">
        <div class="absolute -left-24 -bottom-24 w-96 h-96 rounded-full bg-brand-500/20 blur-3xl"></div>
        <div class="max-w-6xl mx-auto px-4 py-20 sm:py-28 relative">
          <div class="text-center max-w-2xl mx-auto">
            <span class="inline-block text-[11px] font-mono font-bold tracking-widest uppercase text-brand-300 bg-white/10 px-3 py-1 rounded-full">Por qué elegirnos</span>
            <h2 class="mt-4 text-3xl sm:text-5xl font-extrabold tracking-tight leading-tight">
              Tu moto taxi no puede parar, <span class="text-brand-300">nosotros tampoco.</span>
            </h2>
            <p class="mt-4 text-base sm:text-lg text-brand-100/80">
              Repuestos confiables y atención directa para que vuelvas a trabajar cuanto antes.
            </p>
          </div>

          <div class="mt-14 grid sm:grid-cols-2 lg:grid-cols-4 gap-5 sm:gap-6">
            @for (b of benefits; track b.title) {
              <div class="group bg-white/[0.07] hover:bg-white/[0.12] border border-white/15 hover:border-brand-300/60 rounded-3xl p-7 sm:p-8 backdrop-blur transition-all hover:-translate-y-1">
                <div class="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-brand-400/20 border border-brand-300/30 text-brand-300 flex items-center justify-center group-hover:bg-brand-400 group-hover:text-brand-950 transition-colors">
                  <svg class="w-9 h-9 sm:w-11 sm:h-11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <path [attr.d]="b.icon" />
                  </svg>
                </div>
                <h3 class="mt-6 text-xl sm:text-2xl font-extrabold leading-tight">{{ b.title }}</h3>
                <p class="mt-3 text-sm sm:text-base text-brand-100/75 leading-relaxed">{{ b.text }}</p>
              </div>
            }
          </div>

          <div class="mt-12 text-center">
            <a href="#cotizar" class="inline-block bg-white text-brand-900 font-bold text-sm sm:text-base px-8 py-3.5 rounded-xl hover:bg-brand-50 transition-colors">Pide tu cotización ahora</a>
          </div>
        </div>
      </section>

      <!-- FORMULARIO -->
      <section id="cotizar" class="max-w-3xl mx-auto px-4 py-16">
        <div class="text-center">
          <h2 class="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
            Solicita tu cotización
          </h2>
          <p class="mt-2 text-sm text-slate-500">
            Completa tus datos y los productos que necesitas. Te respondemos a la brevedad.
          </p>
        </div>

        <div class="relative mt-8 bg-white rounded-3xl border border-slate-200 shadow-xl p-5 sm:p-8">
          @if (state() === 'done') {
            <div class="py-10 text-center">
              <div class="mx-auto w-16 h-16 rounded-full bg-brand-100 text-brand-700 flex items-center justify-center text-3xl">✓</div>
              <h3 class="mt-5 text-xl font-extrabold text-slate-900">¡Gracias, te contactaremos pronto!</h3>
              <p class="mt-2 text-sm text-slate-500 max-w-md mx-auto">
                Recibimos tu solicitud.
                @if (sentEmail()) {
                  Te enviamos una confirmación a <b>{{ sentEmail() }}</b
                  >.
                }
                Un asesor se comunicará contigo muy pronto.
              </p>
              <button
                type="button"
                (click)="resetForm()"
                class="mt-6 text-sm font-bold text-brand-700 hover:text-brand-900 cursor-pointer"
              >
                Enviar otra solicitud
              </button>
            </div>
          } @else {
            <form (ngSubmit)="submit()" #f="ngForm" novalidate class="space-y-6">
              <!-- 1. Productos -->
              <div>
                <h3 class="text-xs font-mono font-bold uppercase tracking-wider text-slate-400">
                  1. Productos a cotizar *
                </h3>
                @if (cart().length === 0) {
                  <p class="mt-2 text-sm text-slate-400 bg-slate-50 rounded-xl p-4 text-center">
                    Aún no agregaste productos. Elígelos arriba o escribe uno abajo.
                  </p>
                } @else {
                  <ul class="mt-2 divide-y divide-slate-100 border border-slate-200 rounded-xl">
                    @for (line of cart(); track $index) {
                      <li class="flex items-center gap-3 px-3 py-2.5">
                        <span class="flex-1 text-sm font-semibold text-slate-800 min-w-0 truncate">{{ line.name }}</span>
                        <div class="flex items-center border border-slate-200 rounded-lg">
                          <button type="button" (click)="changeQty($index, -1)" class="w-7 h-7 text-slate-500 hover:bg-slate-100 rounded-l-lg cursor-pointer" aria-label="Menos">−</button>
                          <span class="w-9 text-center text-sm font-mono font-bold">{{ line.quantity }}</span>
                          <button type="button" (click)="changeQty($index, 1)" class="w-7 h-7 text-slate-500 hover:bg-slate-100 rounded-r-lg cursor-pointer" aria-label="Más">+</button>
                        </div>
                        <button type="button" (click)="removeLine($index)" class="text-slate-300 hover:text-rose-500 text-lg cursor-pointer" aria-label="Quitar">×</button>
                      </li>
                    }
                  </ul>
                }
                <div class="mt-2 flex gap-2">
                  <input
                    name="custom"
                    [(ngModel)]="customProduct"
                    (keydown.enter)="$event.preventDefault(); addCustom()"
                    maxlength="255"
                    placeholder="¿No lo ves? Escribe otro producto (ej. Bujía NGK)"
                    class="flex-1 text-sm bg-slate-50 border border-slate-300 rounded-xl px-3 py-2.5 focus:bg-white focus:ring-2 focus:ring-brand-600/20 focus:border-brand-700 outline-none"
                  />
                  <button type="button" (click)="addCustom()" class="text-sm font-bold text-brand-700 border border-brand-200 hover:bg-brand-50 rounded-xl px-4 cursor-pointer">Agregar</button>
                </div>
                @if (submitted() && cart().length === 0) {
                  <p class="mt-1.5 text-xs text-rose-600">Agrega al menos un producto.</p>
                }
              </div>

              <!-- 2. Datos -->
              <div>
                <h3 class="text-xs font-mono font-bold uppercase tracking-wider text-slate-400">2. Tus datos</h3>
                <div class="mt-2 grid sm:grid-cols-2 gap-3">
                  <div>
                    <label class="block text-xs font-semibold text-slate-600 mb-1" for="fullName">Nombre completo *</label>
                    <input id="fullName" name="fullName" [(ngModel)]="fullName" maxlength="150" autocomplete="name"
                      class="w-full text-sm bg-slate-50 border rounded-xl px-3 py-2.5 focus:bg-white focus:ring-2 focus:ring-brand-600/20 outline-none"
                      [class]="submitted() && !nameValid() ? 'border-rose-400' : 'border-slate-300 focus:border-brand-700'" />
                    @if (submitted() && !nameValid()) { <p class="mt-1 text-xs text-rose-600">Ingresa tu nombre.</p> }
                  </div>
                  <div>
                    <label class="block text-xs font-semibold text-slate-600 mb-1" for="phone">Teléfono / WhatsApp *</label>
                    <input id="phone" name="phone" [(ngModel)]="phone" maxlength="20" inputmode="tel" autocomplete="tel"
                      class="w-full text-sm bg-slate-50 border rounded-xl px-3 py-2.5 focus:bg-white focus:ring-2 focus:ring-brand-600/20 outline-none"
                      [class]="submitted() && !phoneValid() ? 'border-rose-400' : 'border-slate-300 focus:border-brand-700'" />
                    @if (submitted() && !phoneValid()) { <p class="mt-1 text-xs text-rose-600">Ingresa un teléfono válido.</p> }
                  </div>
                  <div>
                    <label class="block text-xs font-semibold text-slate-600 mb-1" for="email">Correo (para enviarte la confirmación)</label>
                    <input id="email" name="email" type="email" [(ngModel)]="email" maxlength="180" autocomplete="email"
                      class="w-full text-sm bg-slate-50 border rounded-xl px-3 py-2.5 focus:bg-white focus:ring-2 focus:ring-brand-600/20 outline-none"
                      [class]="submitted() && !emailValid() ? 'border-rose-400' : 'border-slate-300 focus:border-brand-700'" />
                    @if (submitted() && !emailValid()) { <p class="mt-1 text-xs text-rose-600">Correo inválido.</p> }
                  </div>
                  <div>
                    <label class="block text-xs font-semibold text-slate-600 mb-1" for="company">Taller o empresa</label>
                    <input id="company" name="company" [(ngModel)]="company" maxlength="180" autocomplete="organization"
                      class="w-full text-sm bg-slate-50 border border-slate-300 rounded-xl px-3 py-2.5 focus:bg-white focus:ring-2 focus:ring-brand-600/20 focus:border-brand-700 outline-none" />
                  </div>
                  <div [class]="district === otherDistrict ? '' : 'sm:col-span-2'">
                    <label class="block text-xs font-semibold text-slate-600 mb-1" for="district">Distrito</label>
                    <select id="district" name="district" [(ngModel)]="district"
                      class="w-full text-sm bg-slate-50 border border-slate-300 rounded-xl px-3 py-2.5 focus:bg-white focus:ring-2 focus:ring-brand-600/20 focus:border-brand-700 outline-none">
                      <option value="">Selecciona tu distrito</option>
                      @for (d of districts; track d) {
                        <option [value]="d">{{ d }}</option>
                      }
                      <option [value]="otherDistrict">Otro (fuera de Lima)</option>
                    </select>
                  </div>
                  @if (district === otherDistrict) {
                    <div>
                      <label class="block text-xs font-semibold text-slate-600 mb-1" for="otherDetail">¿De dónde nos escribes? *</label>
                      <input id="otherDetail" name="otherDetail" [(ngModel)]="otherDetail" maxlength="100"
                        placeholder="Distrito, provincia y región (ej. Huaral, Lima)"
                        class="w-full text-sm bg-slate-50 border rounded-xl px-3 py-2.5 focus:bg-white focus:ring-2 focus:ring-brand-600/20 outline-none"
                        [class]="submitted() && !otherValid() ? 'border-rose-400' : 'border-slate-300 focus:border-brand-700'" />
                      @if (submitted() && !otherValid()) { <p class="mt-1 text-xs text-rose-600">Cuéntanos de dónde vienes.</p> }
                    </div>
                  }
                  <div class="sm:col-span-2">
                    <label class="block text-xs font-semibold text-slate-600 mb-1" for="message">Mensaje (opcional)</label>
                    <textarea id="message" name="message" [(ngModel)]="message" maxlength="1000" rows="3"
                      class="w-full text-sm bg-slate-50 border border-slate-300 rounded-xl px-3 py-2.5 focus:bg-white focus:ring-2 focus:ring-brand-600/20 focus:border-brand-700 outline-none resize-none"></textarea>
                  </div>
                </div>
              </div>

              <!-- Campo trampa anti-bots: invisible para personas -->
              <div class="absolute -left-[9999px] h-0 w-0 overflow-hidden" aria-hidden="true">
                <input name="website" [(ngModel)]="website" tabindex="-1" autocomplete="off" />
              </div>

              <!-- Consentimiento -->
              <div>
                <label class="flex items-start gap-2.5 text-xs text-slate-600 cursor-pointer">
                  <input type="checkbox" name="accept" [(ngModel)]="accept" class="mt-0.5 w-4 h-4 accent-brand-700" />
                  <span>
                    He leído y acepto la
                    <a routerLink="/privacidad" target="_blank" class="font-bold text-brand-700 underline">Política de Privacidad</a>
                    y los
                    <a routerLink="/terminos" target="_blank" class="font-bold text-brand-700 underline">Términos y Condiciones</a>.
                  </span>
                </label>
                @if (submitted() && !accept) {
                  <p class="mt-1 text-xs text-rose-600">Debes aceptar para continuar.</p>
                }
              </div>

              @if (errorMsg()) {
                <p class="text-sm text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-4 py-3">{{ errorMsg() }}</p>
              }

              <button type="submit" class="w-full bg-brand-700 hover:bg-brand-800 text-white font-bold text-sm rounded-xl py-3.5 transition-colors cursor-pointer">
                Enviar solicitud de cotización
              </button>
            </form>
          }

          <!-- OVERLAY DE CARGA -->
          @if (state() === 'sending') {
            <div class="absolute inset-0 z-10 bg-white/95 rounded-3xl flex flex-col items-center justify-center gap-4" role="status" aria-live="polite">
              <div class="relative w-16 h-16">
                <div class="absolute inset-0 rounded-full border-4 border-brand-100"></div>
                <div class="absolute inset-0 rounded-full border-4 border-brand-600 border-t-transparent animate-spin"></div>
              </div>
              <p class="text-sm font-bold text-slate-700">Enviando tu solicitud...</p>
              <p class="text-xs text-slate-400">Un momento, por favor</p>
            </div>
          }
        </div>
      </section>

      <!-- FOOTER -->
      <footer class="bg-brand-950 text-brand-100/80">
        <div class="max-w-6xl mx-auto px-4 py-12 grid sm:grid-cols-3 gap-8 text-sm">
          <div>
            <div class="flex items-center gap-2.5">
              <app-brand-logo [size]="34" />
              <span class="font-extrabold text-white">{{ business.name }}</span>
            </div>
            <p class="mt-3 text-xs leading-relaxed">Repuestos de calidad para tu moto taxi y vehículo.</p>
          </div>
          <div class="space-y-1.5 text-xs">
            <h4 class="text-white font-bold text-sm mb-2">Contacto</h4>
            <p>📞 {{ business.phone }}</p>
            <p>✉️ {{ business.email }}</p>
            <p>📍 {{ business.address }}</p>
            <p>🕗 {{ business.schedule }}</p>
          </div>
          <div class="space-y-1.5 text-xs">
            <h4 class="text-white font-bold text-sm mb-2">Legal</h4>
            <a routerLink="/terminos" class="block hover:text-white">Términos y Condiciones</a>
            <a routerLink="/privacidad" class="block hover:text-white">Política de Privacidad</a>
            <a routerLink="/cookies" class="block hover:text-white">Política de Cookies</a>
          </div>
        </div>
        <div class="border-t border-white/10 py-4 text-center text-[11px] text-brand-100/50">
          © {{ year }} {{ business.legalName }}. RUC {{ business.ruc }}. Todos los derechos reservados.
        </div>
      </footer>

      <!-- WhatsApp -->
      <a
        [href]="'https://wa.me/' + business.whatsapp"
        target="_blank"
        rel="noopener"
        class="fixed bottom-5 right-5 z-30 w-12 h-12 rounded-full bg-[#25D366] text-white flex items-center justify-center shadow-lg hover:scale-105 transition-transform"
        aria-label="Escríbenos por WhatsApp"
      >
        <svg class="w-6 h-6" viewBox="0 0 24 24" fill="currentColor"><path d="M20.5 3.5A11.8 11.8 0 0012 0C5.4 0 0 5.4 0 12c0 2.1.6 4.2 1.6 6L0 24l6.2-1.6A12 12 0 0012 24c6.6 0 12-5.4 12-12 0-3.2-1.2-6.2-3.5-8.5zM12 22a10 10 0 01-5.1-1.4l-.4-.2-3.7 1 1-3.6-.2-.4A10 10 0 1112 22zm5.5-7.5c-.3-.1-1.8-.9-2.1-1-.3-.1-.5-.1-.7.1l-1 1.2c-.2.2-.4.2-.7.1a8.2 8.2 0 01-4.1-3.6c-.3-.5.3-.5.9-1.6.1-.2 0-.4 0-.5l-1-2.3c-.2-.6-.5-.5-.7-.5h-.6c-.2 0-.5.1-.8.4-.3.3-1 1-1 2.5s1.1 2.9 1.2 3.1c.1.2 2.1 3.2 5.1 4.5 1.9.8 2.6.9 3.5.7.6-.1 1.8-.7 2-1.4.3-.7.3-1.3.2-1.4-.1-.1-.3-.2-.6-.3z"/></svg>
      </a>
    </div>
  `,
})
export class LandingComponent implements OnInit {
  private readonly api = inject(WebQuotesApiService);
  private readonly destroyRef = inject(DestroyRef);

  readonly business = BUSINESS;
  readonly slides = SLIDES;
  readonly districts = LIMA_DISTRICTS;
  readonly otherDistrict = OTHER_DISTRICT;
  readonly slide = signal(0);
  readonly paused = signal(false);
  readonly productsPaused = signal(false);
  private readonly track = viewChild<ElementRef<HTMLElement>>('track');
  readonly year = new Date().getFullYear();
  readonly skeletons = [1, 2, 3, 4, 5, 6, 7, 8];
  readonly benefits = [
    { icon: 'M13 2L3 14h9l-1 8 10-12h-9l1-8z', title: 'Respuesta rápida', text: 'Un asesor te contacta con tu cotización lo antes posible, sin vueltas.' },
    { icon: 'M14.7 6.3a4 4 0 00-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 005.4-5.4l-2.5 2.5-2.4-.6-.6-2.4z', title: 'Repuestos confiables', text: 'Trabajamos con marcas reconocidas y mantenemos stock permanente.' },
    { icon: 'M5 12.5l4.5 4.5L19 7.5M12 2l8 3v6c0 5-3.5 9-8 11-4.5-2-8-6-8-11V5z', title: 'Calidad garantizada', text: 'Piezas probadas para trabajo pesado, con respaldo en cada compra.' },
    { icon: 'M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z', title: 'Atención personalizada', text: 'Te ayudamos a encontrar el repuesto exacto para tu TVS King.' },
  ];

  readonly products = signal<FeaturedProduct[]>([]);
  readonly loadingProducts = signal(true);
  readonly cart = signal<CartLine[]>([]);
  readonly state = signal<FormState>('idle');
  readonly submitted = signal(false);
  readonly errorMsg = signal('');
  readonly sentEmail = signal('');

  fullName = '';
  phone = '';
  email = '';
  company = '';
  district = '';
  otherDetail = '';
  message = '';
  website = '';
  accept = false;
  customProduct = '';

  readonly cartIds = computed(() => new Set(this.cart().map((l) => l.productId)));

  ngOnInit(): void {
    // Avance automático del slider (se detiene al pasar el mouse)
    const timerId = setInterval(() => {
      if (!this.paused()) this.go(this.slide() + 1);
    }, 4500);
    // Avance automático del carrusel de productos
    const productsTimer = setInterval(() => {
      if (!this.productsPaused()) this.scrollProducts(1);
    }, 3500);
    this.destroyRef.onDestroy(() => {
      clearInterval(timerId);
      clearInterval(productsTimer);
    });

    this.api.featuredProducts().subscribe({
      next: (list) => {
        this.products.set(list);
        this.loadingProducts.set(false);
      },
      error: () => this.loadingProducts.set(false),
    });
  }

  /** Mueve el carrusel de productos una "página" y vuelve al inicio al llegar al final */
  scrollProducts(direction: 1 | -1): void {
    const el = this.track()?.nativeElement;
    if (!el) return;
    const atEnd = el.scrollLeft + el.clientWidth >= el.scrollWidth - 4;
    if (direction === 1 && atEnd) {
      el.scrollTo({ left: 0, behavior: 'smooth' });
    } else if (direction === -1 && el.scrollLeft <= 4) {
      el.scrollTo({ left: el.scrollWidth, behavior: 'smooth' });
    } else {
      el.scrollBy({ left: direction * el.clientWidth * 0.8, behavior: 'smooth' });
    }
  }

  go(index: number): void {
    const n = this.slides.length;
    this.slide.set(((index % n) + n) % n);
  }

  /** Agrega el repuesto del slide a la cotización y baja al formulario */
  quoteSlide(name: string): void {
    const match = this.products().find((p) => p.name === name);
    if (match) {
      if (!this.inCart(match.id)) this.addProduct(match);
    } else if (!this.cart().some((l) => l.name === name)) {
      this.cart.update((c) => [...c, { name, quantity: 1 }]);
    }
    document.getElementById('cotizar')?.scrollIntoView({ behavior: 'smooth' });
  }

  inCart(id: string): boolean {
    return this.cartIds().has(id);
  }

  addProduct(p: FeaturedProduct): void {
    if (this.inCart(p.id)) {
      this.cart.update((c) => c.filter((l) => l.productId !== p.id));
      return;
    }
    this.cart.update((c) => [...c, { productId: p.id, name: p.name, quantity: 1 }]);
  }

  addCustom(): void {
    const name = this.customProduct.trim();
    if (!name) return;
    this.cart.update((c) => [...c, { name, quantity: 1 }]);
    this.customProduct = '';
  }

  changeQty(index: number, delta: number): void {
    this.cart.update((c) =>
      c.map((l, i) =>
        i === index ? { ...l, quantity: Math.min(99999, Math.max(1, l.quantity + delta)) } : l,
      ),
    );
  }

  removeLine(index: number): void {
    this.cart.update((c) => c.filter((_, i) => i !== index));
  }

  nameValid(): boolean {
    return this.fullName.trim().length >= 3;
  }
  phoneValid(): boolean {
    return /^[0-9+()\s-]{7,20}$/.test(this.phone.trim());
  }
  otherValid(): boolean {
    return this.district !== OTHER_DISTRICT || this.otherDetail.trim().length >= 3;
  }
  emailValid(): boolean {
    const e = this.email.trim();
    return !e || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
  }

  /** Distrito de Lima, o "Otro: <detalle>" cuando viene de fuera */
  private districtValue(): string {
    if (this.district === OTHER_DISTRICT) return `Otro: ${this.otherDetail.trim()}`;
    return this.district;
  }

  submit(): void {
    this.submitted.set(true);
    this.errorMsg.set('');
    if (
      !this.nameValid() ||
      !this.phoneValid() ||
      !this.emailValid() ||
      !this.otherValid() ||
      !this.accept ||
      this.cart().length === 0
    ) {
      return;
    }

    this.state.set('sending');
    const email = this.email.trim();
    const payload = {
      fullName: this.fullName.trim(),
      phone: this.phone.trim(),
      ...(email && { email }),
      ...(this.company.trim() && { company: this.company.trim() }),
      ...(this.districtValue() && { city: this.districtValue() }),
      ...(this.message.trim() && { message: this.message.trim() }),
      items: this.cart().map((l) =>
        l.productId
          ? { productId: l.productId, quantity: l.quantity }
          : { productName: l.name, quantity: l.quantity },
      ),
      acceptPrivacy: true,
      ...(this.website && { website: this.website }),
    };

    // La animación de carga dura al menos 1.2 s para que la transición se sienta natural
    forkJoin([this.api.submit(payload), timer(1200)]).subscribe({
      next: () => {
        this.sentEmail.set(email);
        this.state.set('done');
      },
      error: (err: { status?: number }) => {
        this.state.set('idle');
        this.errorMsg.set(
          err?.status === 429
            ? 'Enviaste demasiadas solicitudes. Intenta de nuevo en un minuto.'
            : 'No pudimos enviar tu solicitud. Revisa tus datos e inténtalo nuevamente.',
        );
      },
    });
  }

  resetForm(): void {
    this.fullName = this.phone = this.email = this.company = this.district = this.otherDetail = this.message = '';
    this.website = this.customProduct = '';
    this.accept = false;
    this.cart.set([]);
    this.submitted.set(false);
    this.errorMsg.set('');
    this.state.set('idle');
  }
}
