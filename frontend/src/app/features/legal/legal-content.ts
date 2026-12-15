import { BUSINESS } from '../landing/landing-config';

export interface LegalSection {
  title: string;
  paragraphs: string[];
}

export interface LegalDoc {
  title: string;
  intro: string;
  sections: LegalSection[];
}

const B = BUSINESS;

export const LEGAL_DOCS: Record<string, LegalDoc> = {
  terminos: {
    title: 'Términos y Condiciones',
    intro: `Al usar el sitio web de ${B.name} y solicitar cotizaciones a través de él, aceptas los siguientes términos.`,
    sections: [
      {
        title: '1. Quiénes somos',
        paragraphs: [
          `Este sitio es operado por ${B.legalName}, con RUC ${B.ruc}, domicilio en ${B.address}. Nos dedicamos a la venta de repuestos y autopartes.`,
        ],
      },
      {
        title: '2. Uso del sitio',
        paragraphs: [
          'El sitio es de uso informativo y comercial. Te comprometes a usarlo de buena fe, a no intentar vulnerar su seguridad y a proporcionar información veraz en los formularios.',
          'Está prohibido el uso de programas automatizados para enviar solicitudes masivas o falsas.',
        ],
      },
      {
        title: '3. Cotizaciones',
        paragraphs: [
          'Enviar el formulario de cotización no constituye una compra ni obliga a ninguna de las partes. Es una solicitud de información comercial.',
          'Los precios, descuentos, disponibilidad de stock y plazos de entrega serán confirmados por un asesor y pueden variar hasta la confirmación escrita de la proforma. Las proformas tienen la vigencia indicada en ellas.',
          'Las imágenes y descripciones de los productos son referenciales. Verifica la compatibilidad del repuesto con tu vehículo antes de comprar.',
        ],
      },
      {
        title: '4. Comprobantes y pagos',
        paragraphs: [
          'La venta se formaliza con la emisión del comprobante de pago electrónico correspondiente (boleta o factura) conforme a la normativa de SUNAT.',
        ],
      },
      {
        title: '5. Propiedad intelectual',
        paragraphs: [
          `Los logos, textos, diseños e imágenes del sitio pertenecen a ${B.legalName} o a sus licenciantes. No pueden reproducirse sin autorización previa.`,
        ],
      },
      {
        title: '6. Limitación de responsabilidad',
        paragraphs: [
          'Hacemos lo posible por mantener el sitio disponible y la información actualizada, pero no garantizamos que esté libre de errores o interrupciones. No respondemos por daños derivados del uso del sitio, salvo los casos en que la ley disponga lo contrario.',
        ],
      },
      {
        title: '7. Protección de datos',
        paragraphs: [
          'El tratamiento de tus datos personales se rige por nuestra Política de Privacidad.',
        ],
      },
      {
        title: '8. Cambios y ley aplicable',
        paragraphs: [
          'Podemos modificar estos términos en cualquier momento; la versión vigente es la publicada en esta página. Se rigen por las leyes de la República del Perú y cualquier controversia se someterá a los jueces y tribunales de Lima, sin perjuicio de los derechos que la ley otorga al consumidor.',
        ],
      },
      {
        title: '9. Contacto',
        paragraphs: [`Escríbenos a ${B.email} o llámanos al ${B.phone}.`],
      },
    ],
  },

  privacidad: {
    title: 'Política de Privacidad y Protección de Datos Personales',
    intro: `En ${B.name} respetamos tu privacidad. Esta política explica cómo tratamos tus datos conforme a la Ley N.° 29733, Ley de Protección de Datos Personales, y su Reglamento (D.S. N.° 016-2024-JUS).`,
    sections: [
      {
        title: '1. Titular del banco de datos',
        paragraphs: [
          `${B.legalName}, RUC ${B.ruc}, con domicilio en ${B.address}. Contacto para temas de privacidad: ${B.email}.`,
        ],
      },
      {
        title: '2. Datos que recopilamos',
        paragraphs: [
          'A través del formulario de cotización: nombre completo y teléfono (obligatorios); correo electrónico, empresa o taller y distrito o lugar de procedencia (opcionales); los productos y cantidades que solicitas y el mensaje que nos escribas.',
          'No solicitamos datos sensibles ni datos de pago en este sitio.',
        ],
      },
      {
        title: '3. Finalidad del tratamiento',
        paragraphs: [
          'Usamos tus datos para: (a) contactarte y atender tu solicitud de cotización; (b) enviarte, si indicaste correo, una confirmación de tu solicitud; (c) gestionar la relación comercial si decides comprar.',
          'No usamos tus datos para fines publicitarios sin tu consentimiento adicional y no los vendemos a terceros.',
        ],
      },
      {
        title: '4. Consentimiento',
        paragraphs: [
          'Para enviar el formulario debes aceptar expresamente esta política. Puedes revocar tu consentimiento en cualquier momento escribiéndonos al correo indicado.',
        ],
      },
      {
        title: '5. Con quién compartimos tus datos',
        paragraphs: [
          'Solo con proveedores que nos prestan servicios necesarios para operar (por ejemplo, el servicio de envío de correos electrónicos y la infraestructura de alojamiento), quienes tratan los datos únicamente por nuestra cuenta y bajo medidas de seguridad. Podemos entregar información a autoridades cuando la ley lo exija.',
        ],
      },
      {
        title: '6. Plazo de conservación',
        paragraphs: [
          'Conservamos tus datos mientras sean necesarios para atender tu solicitud y la relación comercial, y por los plazos que exijan las normas tributarias y comerciales. Luego se eliminan o anonimizan.',
        ],
      },
      {
        title: '7. Tus derechos',
        paragraphs: [
          `Puedes ejercer tus derechos de acceso, rectificación, cancelación y oposición escribiendo a ${B.email} con una copia de tu documento de identidad. Responderemos dentro de los plazos legales. Si consideras que no atendimos tu solicitud, puedes acudir a la Autoridad Nacional de Protección de Datos Personales.`,
        ],
      },
      {
        title: '8. Seguridad',
        paragraphs: [
          'Aplicamos medidas técnicas y organizativas para proteger tus datos: conexión cifrada (HTTPS), acceso restringido al personal autorizado y registro de actividad.',
        ],
      },
      {
        title: '9. Menores de edad',
        paragraphs: ['Este sitio no está dirigido a menores de 18 años.'],
      },
      {
        title: '10. Cambios en esta política',
        paragraphs: [
          `Podemos actualizar esta política. La fecha de la última actualización es el ${B.lastLegalUpdate}.`,
        ],
      },
    ],
  },

  cookies: {
    title: 'Política de Cookies y Almacenamiento Local',
    intro: 'Te explicamos qué tecnologías de almacenamiento usa este sitio.',
    sections: [
      {
        title: '1. ¿Qué usamos?',
        paragraphs: [
          'La página pública de cotización no usa cookies de publicidad ni de seguimiento de terceros, y no incluye herramientas de analítica.',
          'El sistema interno para el personal usa almacenamiento local del navegador únicamente para mantener la sesión iniciada. Es estrictamente necesario y no requiere consentimiento.',
        ],
      },
      {
        title: '2. Cómo gestionarlas',
        paragraphs: [
          'Puedes borrar o bloquear el almacenamiento local desde la configuración de tu navegador. Si en el futuro incorporamos cookies de analítica o marketing, te pediremos tu consentimiento antes de activarlas y actualizaremos esta política.',
        ],
      },
      {
        title: '3. Contacto',
        paragraphs: [`Consultas: ${B.email}.`],
      },
    ],
  },
};
