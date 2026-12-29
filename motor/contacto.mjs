// Teléfono y correo del cliente: se aceptan como la gente los escribe y se guardan en un solo formato.
import { esCorreo } from './gmail.mjs';

const REPETIDO = /^(\d)\1+$/;
// Lista cerrada: solo dominios que casi siempre son un error de dedo. Medir parecido confundiría a mail.com o ymail.com, que sí existen.
const ERRORES = {
  'gmail.com': ['gmial.com', 'gmal.com', 'gmil.com', 'gmai.com', 'gamil.com', 'gnail.com', 'gmaill.com', 'gmaul.com', 'gmail.co', 'gmail.cm', 'gmail.om', 'gmail.com.mx'],
  'hotmail.com': ['hotmial.com', 'hotmal.com', 'hotmai.com', 'hotmil.com', 'homail.com', 'hormail.com', 'hotmaill.com', 'hotmail.co', 'hotmail.cm'],
  'outlook.com': ['outlok.com', 'outloo.com', 'outlock.com', 'oulook.com', 'outlook.co', 'outlook.cm'],
  'yahoo.com': ['yaho.com', 'yhoo.com', 'yahooo.com', 'yahoo.co', 'yahoo.cm'],
  'icloud.com': ['iclod.com', 'icoud.com', 'icloud.co', 'icloud.cm'],
};
const DOMINIOS = new Map(Object.entries(ERRORES).flatMap(([bueno, malos]) => malos.map((malo) => [malo, bueno])));

// En México se escriben 10 dígitos, a veces con 044, 045 o 01, que ya no se marcan; WhatsApp todavía agrega un "1" tras el 52.
// Un número extranjero solo se acepta con "+": sin él, no se puede distinguir de uno mexicano.
export function leerTelefono(texto) {
  const t = String(texto ?? '').trim();
  if (!/^\+?[\d\s().-]+$/.test(t)) return '';
  const digitos = t.replace(/\D/g, '');
  const mexicano = /^(?:(?:00)?521?|04[45]|01)?([2-9]\d{9})$/.exec(digitos)?.[1];
  if (mexicano) return REPETIDO.test(mexicano) ? '' : `+52${mexicano}`;
  return t.startsWith('+') && /^(?!52)[1-9]\d{7,14}$/.test(digitos) ? `+${digitos}` : '';
}

// El número del chat siempre trae código de país, pero puede llegar sin el "+".
export function leerTelefonoDelChat(texto) {
  return leerTelefono(texto) || leerTelefono(`+${String(texto ?? '').trim()}`);
}

// No se corrige por el cliente: si el dominio parece un error de dedo, se le pregunta.
export function leerCorreo(texto) {
  const correo = texto.trim().toLowerCase().replace(/^[<("']*(?:mailto:)?/, '').replace(/[>)"'.,;:]+$/, '');
  const [usuario, dominio] = correo.split('@');
  if (!esCorreo(correo) || /^\.|\.$|\.\./.test(usuario)) return { error: 'El correo parece incompleto. ¿Me lo compartes otra vez?' };
  const bueno = DOMINIOS.get(dominio.replace(/\.con$/, '.com')) ?? (dominio.endsWith('.con') ? dominio.replace(/\.con$/, '.com') : null); // ".con" no existe
  if (!bueno) return { correo };
  const sugerencia = `${usuario}@${bueno}`;
  return { sugerencia, error: `¿Tu correo es ${sugerencia}?` };
}
