# 🚀 Manual de Despliegue — MesaLista POS

> **Sistema:** MesaLista POS — Sistema Integral de Gestión Restaurantera y Punto de Venta  
> **Cliente Piloto:** Luigie's Restaurante Nocturno (Popayán, Cauca, Colombia)  
> **Versión:** `v1.1.0`  
> **Rama de Integración:** `develop`

Este manual detalla los procedimientos oficiales para desplegar **MesaLista POS** en tres escenarios:
1. **Producción en la Nube (Plan Gratuito Permanente):** Neon (PostgreSQL) + Render (Backend NestJS 12) + Vercel (Frontend Angular 22) + Google OAuth 2.0 + Brevo.
2. **Contenedores con Docker Compose:** Servidor local o VPS con PostgreSQL 16, Backend y Frontend Nginx.
3. **Entorno Local de Desarrollo:** Ejecución directa con Node.js y npm.

---

## 1. Arquitectura de Despliegue

| Componente | Plataforma (Nube) | Alternativa Contenedor / Local | Costo Nube |
| :--- | :--- | :--- | :--- |
| **Frontend SPA** | [Vercel](https://vercel.com) (`https://mesa-lista-virid.vercel.app`) | Nginx (`frontend/Dockerfile`) / `ng serve` | **$0 / mes** |
| **Backend API REST** | [Render](https://render.com) (`https://mesalista-p0pf.onrender.com`) | Node 20 Alpine (`backend/Dockerfile`) / `nest start` | **$0 / mes** |
| **Base de Datos** | [Neon.tech](https://neon.tech) (PostgreSQL 16 Serverless) | `postgres:16-alpine` (`docker-compose.yml`) o PostgreSQL 16 local | **$0 / mes** |
| **Autenticación OIDC** | Google Cloud Console (Google Identity Services) | Google Identity Services (OIDC) | **$0 / mes** |
| **Correo Transaccional** | [Brevo](https://www.brevo.com) REST API v3 (Puerto 443 HTTPS) | Brevo REST API / SMTP opcional | **$0 / mes** |

---

## 2. Prerrequisitos y Servicios Externos

### 2.1 Herramientas (para Docker o Local)
- **Node.js:** v20.x o v24.x LTS y **npm** v10+.
- **Git:** Para clonar el repositorio (`https://github.com/juanesmartinezunicauca/MesaLista`).
- **Docker & Docker Compose** *(opcional, requerido solo para despliegue en contenedores)*.

### 2.2 Configuración de Google OAuth 2.0 (Google Cloud Console)
1. Ingresa a [Google Cloud Console](https://console.cloud.google.com) y selecciona o crea el proyecto `MesaLista`.
2. Configura **APIs y servicios > Pantalla de consentimiento de OAuth** (tipo **Externo**, nombre `MesaLista`, correo de soporte).
3. Ve a **APIs y servicios > Credenciales > + Crear credenciales > ID de cliente de OAuth** (tipo **Aplicación web**):
   - En **Orígenes autorizados de JavaScript**, agrega:
     - `http://localhost:4200` *(desarrollo local)*
     - `https://mesa-lista-virid.vercel.app` *(o tu dominio final en Vercel, sin `/` al final)*
4. Copia el **Client ID** generado (`*.apps.googleusercontent.com`).

### 2.3 Configuración de Correo Transaccional en Brevo
Render Free bloquea tráfico saliente por puertos SMTP tradicionales (`25`/`465`/`587`). Por esta razón, el envío de códigos de invitación (`INV-XXXXXXXX`) utiliza **Brevo REST API v3** sobre HTTPS (puerto `443`):
1. Crea una cuenta en [Brevo](https://www.brevo.com).
2. Verifica un correo remitente en **Senders & Domains**.
3. Genera una API Key v3 (`xkeysib-...`) y regístrala en `BREVO_API_KEY` junto con `BREVO_SENDER_EMAIL`.

---

## 3. Variables de Entorno

Copia la plantilla [`backend/.env.example`](../backend/.env.example) como `backend/.env` (archivo ignorado por Git). En el arranque, `AppModule` valida las variables requeridas:

| Variable | Uso | Ejemplo / Notas |
| :--- | :--- | :--- |
| `PORT` | Puerto HTTP del backend | `3000` |
| `NODE_ENV` | Modo de ejecución | `production` o `development` |
| `DATABASE_URL` | Cadena PostgreSQL | `postgresql://user:pass@host/neondb?sslmode=require` |
| `JWT_SECRET` | Firma de tokens JWT | Mínimo **32 caracteres** de alta entropía |
| `JWT_EXPIRES_IN` | Expiración de sesión | `12h` |
| `CORS_ORIGIN` | Orígenes permitidos (coma-separados) | `https://mesa-lista-virid.vercel.app` |
| `FRONTEND_URL` | URL pública del frontend | `https://mesa-lista-virid.vercel.app` (sin barra final `/`) |
| `GOOGLE_CLIENT_ID` | Client ID OAuth 2.0 | `xxxx.apps.googleusercontent.com` |
| `BREVO_API_KEY` | API Key REST v3 de Brevo | `xkeysib-...` |
| `BREVO_SENDER_EMAIL` | Remitente verificado en Brevo | `notificaciones@tudominio.com` |
| `PRINTER_INTERFACE` | Impresora ESC/POS opcional (LAN) | `tcp://192.168.1.200:9100` |
| `DB_USER`, `DB_PASSWORD`, `DB_NAME` | Solo para `docker-compose.yml` | Valores por defecto `postgres` / `mesalista` |

---

## 4. Despliegue en Producción en la Nube (Neon + Render + Vercel)

### 4.1 Paso 1: Base de Datos PostgreSQL en Neon
1. Crea un proyecto en [Neon.tech](https://neon.tech) con PostgreSQL 16+ en la misma región donde desplegarás Render (por ejemplo, *US East - Ohio*).
2. Obtén el *Connection String* con `?sslmode=require`.
3. Desde tu terminal local, aplica el esquema Prisma y los datos iniciales (mesas, medios de pago, tipos de gasto y administrador inicial):
   ```bash
   cd backend
   npm install
   npx prisma generate
   DATABASE_URL="postgresql://USUARIO:PASSWORD@HOST/neondb?sslmode=require" npx prisma db push
   DATABASE_URL="postgresql://USUARIO:PASSWORD@HOST/neondb?sslmode=require" npx prisma db seed
   ```
   > **En Windows PowerShell:** define primero `$env:DATABASE_URL="postgresql://..."` y luego ejecuta `npx prisma db push` y `npx prisma db seed`.

### 4.2 Paso 2: Backend NestJS en Render
El repositorio incluye el Blueprint [`render.yaml`](../render.yaml) preconfigurado:

- **Opción A (Blueprint automático):** En [Render](https://render.com) elige **New + > Blueprint**, conecta el repositorio `MesaLista` y completa las variables con `sync: false` (`DATABASE_URL`, `CORS_ORIGIN`, `FRONTEND_URL`, `GOOGLE_CLIENT_ID`, `BREVO_API_KEY`, `BREVO_SENDER_EMAIL`).
- **Opción B (Web Service manual):** Configura en **New + > Web Service**:
  - **Root Directory:** `backend`
  - **Runtime:** `Node`
  - **Branch:** `develop` *(o rama de producción configurada)*
  - **Build Command:** `npm install && npx prisma generate && npx prisma db push --accept-data-loss && npm run build`
  - **Start Command:** `npm run start:prod`
  - **Instance Type:** `Free`
- Verifica que la API responda en:
  - API base: `https://mesalista-p0pf.onrender.com/api/v1`
  - Swagger UI: `https://mesalista-p0pf.onrender.com/api/docs`

> **Seguridad en proxy inverso:** El backend configura `trust proxy = 1` para aplicar `@nestjs/throttler` sobre la IP real del cliente detrás de Render, y valida CORS por `hostname` exacto rechazando orígenes `*.vercel.app` no listados en `CORS_ORIGIN` / `FRONTEND_URL`.

### 4.3 Paso 3: Frontend Angular en Vercel
1. Verifica en [`frontend/src/environments/environment.ts`](../frontend/src/environments/environment.ts) que `apiUrl` y `googleClientId` coincidan con tu backend en Render y Google Cloud Console:
   ```typescript
   export const environment = {
     production: true,
     apiUrl: 'https://mesalista-p0pf.onrender.com/api/v1',
     appName: 'MesaLista',
     googleClientId: 'TU_CLIENT_ID.apps.googleusercontent.com',
   };
   ```
2. En [Vercel](https://vercel.com), selecciona **Add New... > Project** e importa el repositorio:
   - **Framework Preset:** `Angular`
   - **Root Directory:** `frontend`
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist/frontend` *(definido también en [`frontend/vercel.json`](../frontend/vercel.json))*
3. El archivo [`frontend/vercel.json`](../frontend/vercel.json) aplica automáticamente las reglas *SPA rewrite* hacia `/index.html` y las cabeceras de seguridad (`Content-Security-Policy`, `Strict-Transport-Security`, `X-Frame-Options: SAMEORIGIN`, `X-Content-Type-Options: nosniff`, `Referrer-Policy` y `Permissions-Policy`).

---

## 5. Despliegue Contenedorizado con Docker Compose (Local / VPS)

El archivo [`docker-compose.yml`](../docker-compose.yml) orquesta tres servicios aislados en la red `mesalista-net`: `postgres` (sin exponer puerto 5432 al host), `backend` (NestJS puerto `3000`) y `frontend` (Nginx puerto `80`).

1. Crea un archivo `.env` en la raíz del proyecto con al menos `JWT_SECRET` (obligatorio; `docker-compose.yml` falla explícitamente si falta) y tus credenciales:
   ```ini
   DB_USER=postgres
   DB_PASSWORD=tu_password_seguro
   DB_NAME=mesalista
   JWT_SECRET=CAMBIE_ESTO_POR_UN_SECRETO_SEGURO_DE_AL_MENOS_32_CHARS
   JWT_EXPIRES_IN=12h
   CORS_ORIGIN=http://localhost
   ```
2. Construye y levanta los contenedores:
   ```bash
   docker compose up --build -d
   ```
3. Sincroniza el esquema Prisma y datos semilla sobre la base del contenedor:
   ```bash
   docker compose exec backend npx prisma db push
   docker compose exec backend npx prisma db seed
   ```
4. Accesos locales en Docker:
   - **Frontend Web (Nginx):** `http://localhost:80`
   - **Backend API y Swagger:** `http://localhost:3000/api/v1` y `http://localhost:3000/api/docs`
5. Comandos operativos útiles:
   ```bash
   docker compose logs -f
   docker compose down
   ```
   > **Nota sobre [`frontend/nginx.conf`](../frontend/nginx.conf):** si despliegas con Docker y Google OAuth en otro dominio/puerto, actualiza la directiva `Content-Security-Policy` de Nginx para autorizar `https://accounts.google.com` y tu URL de API.

---

## 6. Despliegue y Ejecución en Entorno Local (Sin Docker)

1. Clona el repositorio e instala dependencias del backend:
   ```bash
   git clone https://github.com/juanesmartinezunicauca/MesaLista.git
   cd MesaLista/backend
   npm install
   cp .env.example .env
   ```
2. Edita `backend/.env` con tu `DATABASE_URL` local o de Neon, `JWT_SECRET` y `GOOGLE_CLIENT_ID`, luego ejecuta:
   ```bash
   npx prisma generate
   npx prisma db push
   npx prisma db seed
   npm run start:dev
   ```
3. En otra terminal, inicia el frontend Angular:
   ```bash
   cd ../frontend
   npm install
   npm start
   ```
4. Accede a `http://localhost:4200` (y Swagger local en `http://localhost:3000/api/docs`).

---

## 7. Configuración de Impresión Térmica (Comandas y Facturas)

MesaLista soporta tickets térmicos de **80 mm** y **58 mm** para **Cliente** y **Comanda de Cocina**:
- **Modo Navegador (Nube Vercel + Render o PC de Caja):**
  1. Instala los drivers de la impresora térmica en Windows/macOS/Linux del computador de caja y establécela como impresora predeterminada (o selecciónala en el diálogo del navegador).
  2. En el modal de facturación de **MesaLista POS**, selecciona el ancho de papel (**80 mm** o **58 mm**) y activa **Ticket Cliente** / **Comanda Cocina** según necesites.
  3. Cuando ambos están marcados, el sistema los agrupa en un solo trabajo de impresión separados por salto de página térmico (`page-break-after: always`) para corte automático entre comprobantes.
- **Modo ESC/POS Directo en Red Local (Opcional):**
  - Disponible cuando el backend corre en la misma red LAN que la impresora configurando `PRINTER_INTERFACE="tcp://IP_IMPRESORA:9100"`.

---

## 8. Verificación Post-Despliegue y Solución de Problemas

### 8.1 Checklist de Verificación en Producción
1. Abrir `https://mesa-lista-virid.vercel.app/cliente` y confirmar carga de la carta pública sin exposición del campo `costo`.
2. Abrir `https://mesalista-p0pf.onrender.com/api/docs` y verificar que Swagger UI cargue la especificación OpenAPI 3.0.
3. Iniciar sesión en `/login` con Google como `administrador` y validar acceso a **Mesas**, **Cocina**, **Domicilios**, **Caja**, **Catálogo** y **Reportes**.
4. Probar la creación de un colaborador con correo electrónico y confirmar la recepción del código `INV-XXXXXXXX` vía Brevo.

### 8.2 Incidentes Comunes
- **Demora de 30–50 s en la primera petición a Render:** comportamiento esperado del plan *Render Free* tras periodo de inactividad (*cold start*); las peticiones siguientes responden normalmente.
- **Error de Google Sign-In o CORS en producción:** verifica que el dominio exacto de Vercel (sin `/` final) esté registrado tanto en **Google Cloud Console > Orígenes autorizados de JavaScript** como en `CORS_ORIGIN` y `FRONTEND_URL` de Render.
- **Recargar una ruta Angular devuelve `404`:** valida que el despliegue use [`frontend/vercel.json`](../frontend/vercel.json) (en Vercel) o [`frontend/nginx.conf`](../frontend/nginx.conf) (en Docker) para redirigir rutas SPA hacia `/index.html`.
