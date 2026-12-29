import test from 'node:test';
import assert from 'node:assert/strict';
import { leerCorreo, leerTelefono, leerTelefonoDelChat } from './contacto.mjs';

test('el número se guarda con +52 aunque el cliente lo escriba como se acostumbra en México', () => {
  for (const t of ['5512345678', '55 1234 5678', '(55) 1234-5678', '55-12-34-56-78', '55.1234.5678', '+52 55 1234 5678', '52 55 1234 5678', '5215512345678', '+52 1 55 1234 5678', '0052 55 1234 5678', '044 55 1234 5678', '045 55 1234 5678', '01 55 1234 5678']) {
    assert.equal(leerTelefono(t), '+525512345678', t);
  }
  assert.equal(leerTelefono('52 1234 5678'), '+525212345678'); // aquí 52 es parte del número
});
test('un número extranjero solo se acepta con su código de país', () => {
  assert.deepEqual(['+57 300 123 4567', '+1 415 555 2671'].map(leerTelefono), ['+573001234567', '+14155552671']);
  assert.deepEqual(['5215512345678', '+573001234567', '573001234567', '', '12345'].map(leerTelefonoDelChat), ['+525512345678', '+573001234567', '+573001234567', '', '']);
});
test('no adivina un número incompleto, repetido o con texto', () => {
  for (const t of ['', '1234 5678', '551234567', '55123456789', '0123456789', '5555555555', '+52 55 1234 567', '+52 55 1234 56789', '55 2345 678a', '55 1234 5678 ext 12', '573001234567']) assert.equal(leerTelefono(t), '', t);
});
test('el correo se guarda en minúsculas y sin lo que lo rodea', () => {
  for (const t of ['Luz.Vega@GMAIL.COM', 'luz.vega@gmail.com.', 'luz.vega@gmail.com,', '<luz.vega@gmail.com>', '(luz.vega@gmail.com)', '"luz.vega@gmail.com"', 'mailto:luz.vega@gmail.com']) assert.deepEqual(leerCorreo(t), { correo: 'luz.vega@gmail.com' }, t);
});
test('ante un error de dedo conocido pregunta; no corrige por el cliente', () => {
  for (const [escrito, sugerencia] of Object.entries({ 'gmial.com': 'gmail.com', 'gmal.com': 'gmail.com', 'gnail.com': 'gmail.com', 'gmail.co': 'gmail.com', 'gmail.con': 'gmail.com', 'gmail.com.mx': 'gmail.com', 'hotmai.com': 'hotmail.com', 'hotmal.com': 'hotmail.com',
    'outlok.com': 'outlook.com', 'yaho.com': 'yahoo.com', 'iclod.com': 'icloud.com', 'empresa.con': 'empresa.com' })) {
    assert.deepEqual(leerCorreo(`Luz@${escrito}`), { sugerencia: `luz@${sugerencia}`, error: `¿Tu correo es luz@${sugerencia}?` }, escrito);
  }
  for (const d of ['gmail.com', 'hotmail.com', 'hotmail.es', 'hotmail.com.mx', 'outlook.es', 'yahoo.com.mx', 'live.com.mx', 'icloud.com', 'ymail.com', 'mail.com', 'prodigy.net.mx', 'empresa.mx', 'conacyt.mx']) assert.deepEqual(leerCorreo(`luz@${d}`), { correo: `luz@${d}` }, d);
});
test('un correo incompleto se vuelve a pedir', () => {
  for (const t of ['luz', 'luz@', 'luz@gmail', 'luz vega@gmail.com', 'luz @gmail.com', 'luz..vega@gmail.com', '.luz@gmail.com', 'luz.@gmail.com', 'a@b.com\r\nBcc: x@y.com']) assert.ok(leerCorreo(t).error && !leerCorreo(t).sugerencia, t);
});
