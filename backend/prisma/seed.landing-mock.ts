// Datos MOCK para ver la landing y el módulo "Cotizaciones Web" en local.
// Se ejecuta DESPUÉS de seed.demo.ts:  pnpm exec tsx prisma/seed.landing-mock.ts
import { PrismaClient, Prisma, Role, WebQuoteStatus } from '@prisma/client';
import * as bcrypt from 'bcryptjs';

const prisma = new PrismaClient();
const D = (n: number) => new Prisma.Decimal(n);
// Ilustraciones locales servidas por el frontend (frontend/public/parts)
const img = (name: string) => `/parts/${name}.svg`;

const PRODUCTS: [string, string, string, string, number, number, string | null][] = [
  // código, nombre, marca, categoría, precio, stock, imagen
  ['MT-FRE-001', 'Pastillas de freno delanteras TVS King', 'Bosch', 'Frenos', 28, 60, img('brake-pads')],
  ['MT-FRE-002', 'Zapatas de freno posteriores TVS King (juego)', 'Brembo', 'Frenos', 35, 45, img('brake-shoes')],
  ['MT-ENC-001', 'Bujía NGK para TVS King', 'NGK', 'Encendido & Motor', 9.5, 200, img('spark-plug')],
  ['MT-ENC-002', 'Bobina de encendido TVS King 200cc', 'Denso', 'Encendido & Motor', 42, 30, img('ignition-coil')],
  ['MT-FIL-001', 'Filtro de aceite TVS King 200cc', 'Mann', 'Filtros & Lubricantes', 12, 150, img('oil-filter')],
  ['MT-FIL-002', 'Filtro de aire TVS King', 'Mann', 'Filtros & Lubricantes', 18, 90, img('air-filter')],
  ['MT-LUB-001', 'Aceite 20W-50 mineral (1 L)', 'Shell', 'Filtros & Lubricantes', 24, 120, img('oil-bottle')],
  ['MT-TRA-001', 'Kit de transmisión TVS King (cadena y piñones)', 'DID', 'Transmisión', 95, 25, img('chain-kit')],
  ['MT-TRA-002', 'Cable de embrague reforzado TVS King', 'TVS', 'Transmisión', 14, 80, img('cable')],
  ['MT-SUS-001', 'Amortiguador posterior TVS King (par)', 'Monroe', 'Suspensión', 150, 18, img('shock')],
  ['MT-ELE-001', 'Batería 12V 9Ah sellada', 'Yuasa', 'Eléctrico', 120, 22, img('battery')],
  ['MT-ELE-002', 'Faro delantero LED TVS King', 'Philips', 'Eléctrico', 65, 35, img('headlight')],
  ['MT-LLA-001', 'Llanta 4.00-12 con cámara TVS King', 'Michelin', 'Llantas', 135, 40, img('tire')],
  ['MT-LLA-002', 'Cámara de aire 4.00-12', 'Michelin', 'Llantas', 22, 70, img('tire')],
  ['MT-CAR-001', 'Carburador completo TVS King 200cc', 'Keihin', 'Encendido & Motor', 110, 15, img('carburetor')],
  ['MT-CAR-002', 'Espejo retrovisor TVS King (par)', 'Genérico', 'Carrocería', 16, 100, img('mirror')],
];

const QUOTES = [
  { n: 'Carlos Huamán Quispe', p: '987654321', e: 'carlos.huaman@gmail.com', c: 'Mototaxis Huamán', ci: 'Villa El Salvador', m: 'Necesito precio por mayor, somos una flota de 12 unidades.', s: WebQuoteStatus.NEW, h: 1, it: [['MT-FRE-001', 12], ['MT-FIL-001', 24]] },
  { n: 'María Fernández Rojas', p: '912345678', e: null, c: null, ci: 'San Juan de Lurigancho', m: null, s: WebQuoteStatus.NEW, h: 3, it: [['MT-ENC-001', 10], ['MT-ELE-001', 2]] },
  { n: 'Taller Mecánico El Rápido', p: '945123789', e: 'elrapido.taller@hotmail.com', c: 'Taller El Rápido E.I.R.L.', ci: 'Comas', m: 'Entrega en taller por favor. Pago contra entrega.', s: WebQuoteStatus.NEW, h: 6, it: [['MT-TRA-001', 5], ['MT-SUS-001', 3], ['MT-LLA-001', 8]] },
  { n: 'José Luis Paredes', p: '999111222', e: 'jlparedes@outlook.com', c: null, ci: 'Callao', m: 'Busco también retén de cigüeñal, ¿tienen?', s: WebQuoteStatus.SEEN, h: 30, it: [['MT-ENC-002', 2], [null, 4]] },
  { n: 'Rosa Mendoza Campos', p: '956781234', e: 'rosa.mendoza@gmail.com', c: 'Transportes Mendoza SAC', ci: 'Ate', m: null, s: WebQuoteStatus.SEEN, h: 52, it: [['MT-LLA-001', 6], ['MT-LLA-002', 6]] },
  { n: 'Pedro Ramírez Soto', p: '934567890', e: null, c: null, ci: 'Chorrillos', m: null, s: WebQuoteStatus.ATTENDED, h: 100, it: [['MT-CAR-001', 1]] },
  { n: 'Lucía Torres Vega', p: '921987654', e: 'lucia.torres@yahoo.com', c: 'Repuestos Torres', ci: 'Los Olivos', m: 'Quiero revender, ¿manejan precio distribuidor?', s: WebQuoteStatus.ATTENDED, h: 140, it: [['MT-FIL-002', 30], ['MT-LUB-001', 40], ['MT-CAR-002', 20]] },
] as const;

async function main() {
  const supplier = await prisma.supplier.findFirstOrThrow();
  const profile = await prisma.profile.findFirstOrThrow({ where: { name: 'Demo Full Access' } });

  // Usuarios por rol
  const pwd = await bcrypt.hash('Demo2026!', 10);
  for (const [email, role] of [
    ['gerente@lincoln.demo', Role.MANAGER],
    ['vendedor@lincoln.demo', Role.SELLER],
  ] as const) {
    await prisma.user.upsert({
      where: { email },
      update: {},
      create: { email, passwordHash: pwd, role, profileId: profile.id, isActive: true },
    });
  }

  // Productos
  const byCode = new Map<string, { id: string; name: string }>();
  for (const [code, name, brand, category, price, stock, imageUrl] of PRODUCTS) {
    const p = await prisma.product.upsert({
      where: { internalCode: code },
      update: { name, imageUrl },
      create: {
        internalCode: code,
        name,
        brand,
        category,
        imageUrl,
        minStock: 5,
        priceTiers: { create: [{ tier: 1, price: D(price) }, { tier: 2, price: D(price * 0.92) }, { tier: 3, price: D(price * 0.85) }] },
        stocks: { create: [{ supplierId: supplier.id, supplierSku: code, stock, costPrice: D(price * 0.6) }] },
      },
    });
    byCode.set(code, { id: p.id, name: p.name });
  }

  // Cotizaciones web
  await prisma.webQuoteRequest.deleteMany();
  for (const q of QUOTES) {
    const created = new Date(Date.now() - q.h * 3600_000);
    await prisma.webQuoteRequest.create({
      data: {
        fullName: q.n,
        phone: q.p,
        email: q.e,
        company: q.c,
        city: q.ci,
        message: q.m,
        status: q.s,
        consentAt: created,
        seenAt: q.s === WebQuoteStatus.NEW ? null : created,
        createdAt: created,
        items: {
          create: q.it.map(([code, quantity]) => {
            const prod = code ? byCode.get(code) : undefined;
            return prod
              ? { productId: prod.id, productName: prod.name, quantity }
              : { productId: null, productName: 'Retén de cigüeñal 200cc', quantity };
          }),
        },
      },
    });
  }
  console.log(`✅ ${PRODUCTS.length} productos, ${QUOTES.length} cotizaciones web y usuarios por rol.`);
}

main().finally(() => prisma.$disconnect());
