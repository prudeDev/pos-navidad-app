# pos-navidad-app

App de los vendedores del POS de Navidad (Android e iOS). Vende sin internet: todo se guarda
primero en una base local cifrada y se envía al API cuando hay conexión. El diseño completo está
en el *Plan del sistema POS v3*; las referencias `§` del código apuntan a sus secciones.

## Stack

Expo SDK 58 (React Native 0.88) · Expo Router · NativeWind · expo-sqlite con SQLCipher + Drizzle ·
TanStack Query · Zustand · decimal.js · Orval · Jest

## Requisitos

- Node 24
- Una cuenta de Expo para EAS Build (gratuita): `npx eas-cli@latest login`

La app usa módulos nativos (SQLite cifrado y, más adelante, impresora y Argon2), así que **no corre
en Expo Go**: se instala un *development build*.

## Correrla en un celular

1. Compila el development build en la nube (solo cuando cambian dependencias nativas o `app.config.ts`):

   ```sh
   npx eas-cli@latest build --profile development --platform android
   ```

   Al terminar, EAS da un enlace/QR para instalar el APK en el celular.

2. Levanta Metro en la computadora y abre la app instalada; se conecta sola si están en la misma red:

   ```sh
   npm start
   ```

3. Levanta el API (`pos-navidad-api`) y, en la pantalla de registro de la app, escribe la URL del
   servidor con la IP de la computadora (por ejemplo `http://192.168.1.50:8080`). Ese campo solo
   aparece en builds de desarrollo; los demás usan `EXPO_PUBLIC_API_URL`.

4. En el panel, *Dispositivos → Generar código QR*, escanéalo con la app y entra con un vendedor.

## Impresora

Fhrhig DVSU023 (58 mm, ESC/POS). Se empareja primero en los ajustes de Bluetooth de Android (contraseña `1234`)
y luego se elige en *Ajustes → Impresora*, donde hay un ticket de prueba con acentos y ñ. En iOS no se imprime:
la impresora es Bluetooth clásico y iOS no lo permite sin certificación MFi (§8).

## Errores (Sentry)

La app manda sus errores a Sentry solo si el build trae `EXPO_PUBLIC_SENTRY_DSN`, y nunca en desarrollo.
No se envían tokens, PIN, contraseñas, referencias bancarias ni nombres (§17.6): solo el id del usuario y el
código del celular.

Para que los errores muestren el código original, sube los source maps: crea en EAS los secretos
`SENTRY_ORG`, `SENTRY_PROJECT` y `SENTRY_AUTH_TOKEN` y quita `SENTRY_DISABLE_AUTO_UPLOAD` de `eas.json`.

## Comandos

```sh
npm run lint          # oxlint
npm run typecheck     # tsc
npm test              # Jest, incluye contract-tests/
npm run api           # regenera el cliente desde openapi.json
npm run db:generate   # nueva migración de la base local tras cambiar src/db/schema.ts
npm run doctor        # revisa dependencias y configuración de Expo
```

## Estructura

| Carpeta | Contenido |
| --- | --- |
| `src/app/` | Pantallas (Expo Router): registro del celular, inicio de sesión y venta |
| `src/api/` | Cliente HTTP y cliente generado por Orval |
| `src/db/` | Esquema Drizzle de la base local cifrada; las migraciones están en `drizzle/` |
| `src/sync/` | Cola de envío (outbox), push por lotes, pull con cursor y latido |
| `src/domain/` | Cálculos de venta con decimal.js, idénticos al API |
| `src/security/` | Identidad del celular y sesión (tokens en el almacenamiento seguro) |
| `src/catalog/` | Búsqueda local del catálogo |
| `src/printing/` | Ticket de 58 mm (vista previa y comandos ESC/POS) |
| `modules/escpos-printer/` | Módulo nativo de Android para imprimir por Bluetooth clásico (SPP) |
| `contract-tests/` | Copia de `pos-navidad-api/contract-tests`: actualízala cuando cambie allá |

## Seguridad

- La base local va cifrada con SQLCipher; la llave es aleatoria y vive en el almacenamiento seguro del sistema. Si el build no trae SQLCipher, la app no abre la base.
- El access token vive solo en memoria; el refresh token rota en cada uso y se guarda en el almacenamiento seguro, junto con el secreto del celular.
- El celular nunca guarda costos.
