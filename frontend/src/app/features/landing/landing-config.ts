/** Datos de contacto de la landing. ⚠️ DEMO: reemplazar por los datos reales del negocio. */
export const BUSINESS = {
  name: 'Sistema de Repuestos Lincoln',
  shortName: 'Repuestos Lincoln',
  legalName: 'Repuestos Lincoln S.A.C. (DEMO)',
  ruc: '20000000000',
  phone: '+51 999 999 999',
  whatsapp: '51999999999',
  email: 'contacto@repuestoslincoln.demo',
  address: 'Av. Demo 123, Lima, Perú',
  schedule: 'Lun - Sáb: 8:00 a.m. - 6:00 p.m.',
  lastLegalUpdate: '15 de diciembre de 2026',
} as const;

export interface Slide {
  image: string;
  tag: string;
  title: string;
  text: string;
  quoteName: string;
}

/** Diapositivas del hero: repuestos para moto taxi TVS King */
export const SLIDES: Slide[] = [
  { image: '/parts/brake-pads.svg', tag: 'Frenos', title: 'Pastillas de freno TVS King', text: 'Frenada segura y mayor duración para trabajo pesado diario.', quoteName: 'Pastillas de freno delanteras TVS King' },
  { image: '/parts/spark-plug.svg', tag: 'Encendido', title: 'Bujías para TVS King', text: 'Arranque rápido y combustión eficiente en cada recorrido.', quoteName: 'Bujía NGK para TVS King' },
  { image: '/parts/chain-kit.svg', tag: 'Transmisión', title: 'Kit de transmisión', text: 'Cadena y piñones reforzados para máxima fuerza de tracción.', quoteName: 'Kit de transmisión TVS King (cadena y piñones)' },
  { image: '/parts/shock.svg', tag: 'Suspensión', title: 'Amortiguadores posteriores', text: 'Confort y estabilidad aun con carga completa de pasajeros.', quoteName: 'Amortiguador posterior TVS King (par)' },
  { image: '/parts/battery.svg', tag: 'Eléctrico', title: 'Baterías selladas 12V', text: 'Libres de mantenimiento y con arranque confiable.', quoteName: 'Batería 12V 9Ah sellada' },
  { image: '/parts/tire.svg', tag: 'Llantas', title: 'Llantas y cámaras 4.00-12', text: 'Agarre y resistencia para calles de todo tipo.', quoteName: 'Llanta 4.00-12 con cámara TVS King' },
];

/** Los 43 distritos de Lima Metropolitana, en orden alfabético */
export const LIMA_DISTRICTS = [
  'Ancón', 'Ate', 'Barranco', 'Breña', 'Carabayllo', 'Chaclacayo', 'Chorrillos', 'Cieneguilla',
  'Comas', 'El Agustino', 'Independencia', 'Jesús María', 'La Molina', 'La Victoria', 'Lima (Cercado)',
  'Lince', 'Los Olivos', 'Lurigancho-Chosica', 'Lurín', 'Magdalena del Mar', 'Miraflores',
  'Pachacámac', 'Pucusana', 'Pueblo Libre', 'Puente Piedra', 'Punta Hermosa', 'Punta Negra',
  'Rímac', 'San Bartolo', 'San Borja', 'San Isidro', 'San Juan de Lurigancho',
  'San Juan de Miraflores', 'San Luis', 'San Martín de Porres', 'San Miguel', 'Santa Anita',
  'Santa María del Mar', 'Santa Rosa', 'Santiago de Surco', 'Surquillo', 'Villa El Salvador',
  'Villa María del Triunfo',
] as const;

export const OTHER_DISTRICT = 'Otro';
