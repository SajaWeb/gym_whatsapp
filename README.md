# Recepción: WhatsApp con IA para el gimnasio

Panel en Next.js para enlazar un WhatsApp por QR y responder los chats con IA (OpenAI o Kimi), usando datos de Google Sheets y agendando en Google Calendar.

```
Vercel: panel  <->  Postgres (Supabase)  <->  servicio de WhatsApp (equipo 24/7)  <->  WhatsApp, IA, Google
```

El servicio de WhatsApp (`worker/`) **no puede correr en Vercel**: mantiene una conexión permanente y Vercel corta sus funciones a los pocos minutos. Sirve cualquier equipo siempre encendido con Node 22.18 o superior. Solo hace conexiones salientes: no hay que abrir puertos. Si se apaga, la IA deja de responder.

> WhatsApp Web por QR no es una integración oficial y WhatsApp puede restringir o bloquear el número. Úsalo solo para contestar a quien escribe, nunca para mensajes masivos.

## 1. Base de datos

1. Crea un proyecto en [Supabase](https://supabase.com).
2. En **Connect**, copia la cadena **Transaction pooler** (puerto 6543) y agrega `?sslmode=require` al final.

Las tablas se crean solas, en el esquema `gym`.

## 2. Variables

Los mismos tres valores van en Vercel y en el equipo del servicio (archivo `.env.local`; ver `.env.example`):

| Variable | Valor |
|---|---|
| `DATABASE_URL` | Cadena de Supabase |
| `APP_SECRET` | `openssl rand -hex 32`. Cifra las claves guardadas |
| `ADMIN_PASSWORD` | Contraseña del panel, mínimo 10 caracteres |

## 3. Panel en Vercel

Sube el proyecto a un repositorio privado, impórtalo en Vercel, agrega las variables y despliega.

## 4. Servicio de WhatsApp

### En un Mac con macOS 11 o posterior

1. Instala Node.js LTS desde [nodejs.org](https://nodejs.org).
2. Copia el proyecto en la carpeta de inicio, por ejemplo `~/gym_whatsapp`. No sirve en Documentos, Escritorio ni Descargas: macOS bloquea ahí los servicios automáticos.
3. Crea `.env.local` con `DATABASE_URL` y `APP_SECRET` (los mismos de Vercel). La contraseña del panel no hace falta en este equipo.
4. Ejecuta:

```bash
cd ~/gym_whatsapp
./scripts/instalar-mac.sh
```

Arranca solo al iniciar sesión, se reinicia si falla y evita la suspensión. Los mensajes quedan en `~/Library/Logs/gym-whatsapp.log`.

- **Actualizar:** reemplaza los archivos del proyecto (conserva `.env.local` y `data/`) y repite el instalador.
- **Quitar:** `./scripts/desinstalar-mac.sh`
- **Tras un corte de luz:** activa el encendido automático y el inicio de sesión automático en Ajustes del Sistema. Con FileVault activo, alguien debe escribir la contraseña del Mac después de cada reinicio.
- En un portátil: déjalo conectado a la corriente y con la tapa abierta.

### En un PC con Windows 10 u 11 de 64 bits

1. Instala Node.js LTS (x64) desde [nodejs.org](https://nodejs.org).
2. Deja el proyecto en `C:\gym_whatsapp`.
3. Haz doble clic en `scripts\instalar-windows.cmd` y acepta el permiso de administrador. Pide `DATABASE_URL` y `APP_SECRET` (los mismos de Vercel).

Arranca con Windows aunque nadie inicie sesión, se reinicia si falla y desactiva la suspensión con corriente. Los mensajes quedan en `data\servicio.log`.

- **Actualizar:** reemplaza los archivos del proyecto (conserva `.env.local` y `data\`) y repite el instalador.
- **Quitar:** `scripts\desinstalar-windows.cmd`
- **Tras un corte de luz:** activa en la BIOS el encendido automático al volver la energía.

### En Linux

`npm install` y `npm run worker`, con un gestor como [pm2](https://pm2.keymetrics.io) para el arranque automático.

Usa un solo equipo a la vez: dos servicios con la misma base no pueden estar activos.

La sesión queda en `data/whatsapp.db`. Quien tenga ese archivo puede leer y enviar mensajes con el número: no lo compartas ni lo subas a un repositorio.

## 5. Conexiones en el panel

1. **Inteligencia artificial:** elige OpenAI o Kimi y pega su clave de API. Para Kimi debe ser de [platform.kimi.ai](https://platform.kimi.ai) (pago por uso, requiere recarga); la membresía de Kimi y Kimi Code son productos distintos.
2. **Google:**
   1. En [Google Cloud](https://console.cloud.google.com) crea un proyecto y habilita *Google Sheets API* y *Google Calendar API*.
   2. En **IAM y administración > Cuentas de servicio** crea una cuenta, y en **Claves** crea una de tipo JSON. Pega su contenido en el panel.
   3. Comparte la hoja (Lector) y el calendario ("Hacer cambios en los eventos") con el correo que muestra el panel.
   4. Pega el enlace de la hoja y el ID del calendario (Calendar > Configuración del calendario > Integrar el calendario) y usa **Guardar y comprobar**.
3. **WhatsApp:** Enlazar WhatsApp y escanear el QR.

Configura el **Asistente**, ensáyalo en **Probar** y al final activa **Responder automáticamente**.

## Cómo se comporta

- La primera fila de cada hoja son los títulos. En una hoja **pública** cualquier cliente puede preguntar por su contenido; en una **privada** solo recibe las filas con su número de WhatsApp.
- Un evento creado a mano en el calendario bloquea ese horario para todos los servicios. Los de todo el día (festivos) deben marcarse como **Ocupado**.
- Cada servicio tiene sus propios cupos, independientes de los demás.
- Si alguien del equipo responde, desde el celular o el panel, la IA se pausa en ese chat.
- Si la IA falla o el cliente pide una persona, el chat queda como **Necesita atención** y la IA se detiene ahí hasta que la reactives.
- No contesta grupos ni mensajes de hace más de 10 minutos, y no entiende audios ni imágenes: pide que lo escriban.

## Desarrollo

```bash
npm run dev:db      # Postgres en memoria; imprime el DATABASE_URL
npm run dev         # panel
npm test
npm run typecheck
```
