# Autorizar Gmail y Calendar

Se hace una sola vez, con una cuenta de **superadministrador** de Google Workspace. No se crea ninguna llave ni contraseña.

1. Entra a `https://admin.google.com/ac/owl/domainwidedelegation`.
2. Haz clic en **Agregar nuevo**.
3. **ID de cliente:** el que devuelve `gcloud iam service-accounts describe motor-runtime@TU_PROYECTO.iam.gserviceaccount.com --format="value(uniqueId)"`
4. **Alcances de OAuth:** `https://www.googleapis.com/auth/gmail.send,https://www.googleapis.com/auth/calendar.events.owned`
5. Haz clic en **Autorizar**. Puede tardar unos minutos en aplicarse.

Qué permite: enviar correo, y ver y cambiar eventos de los calendarios propios del usuario: "MotorTech - Citas de taller" y "MotorTech - Pruebas de manejo". No puede leer, borrar ni modificar ningún buzón.

Qué debes saber: Google concede este permiso para todo el dominio, así que técnicamente podría actuar a nombre de cualquier usuario. El servicio solo usa la cuenta definida en `infra/entorno.sh`. Para retirarlo, borra esa misma fila.
