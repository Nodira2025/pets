# 🐾 Pets Spa & Grooming - Sistema de Turnos con WhatsApp Bot, n8n y SQLite

Sistema integral para peluquería y baño de perros con temática **Rosa & Blanco**, bot de WhatsApp con escaneo de código QR, persistencia en **SQLite** y **Web App** interactiva con doble canal de conversión.

---

## 🏗️ Arquitectura del Sistema

```mermaid
graph TD
    UserWA[Cliente en WhatsApp] -->|Mensajes / QR| WAGateway[WhatsApp Service / Baileys :3001]
    WAGateway -->|Webhook Inbound| N8N[n8n Workflow Engine :5678]
    WAGateway -->|Fallback Bot Directo| SQLite[(SQLite Database)]
    N8N -->|Consultas y Turnos| BackendAPI[Express API :3000]
    BackendAPI --> SQLite
    UserWeb[Cliente en Web App] -->|Agenda Turno Online| ReactApp[React + Tailwind Web App :5173]
    ReactApp -->|REST API| BackendAPI
    ReactApp -->|CTA directo wa.me| UserWA
```

---

## 🚀 Inicio Rápido (Comandos)

### 1. Inicializar la Base de Datos SQLite
Crea las tablas de servicios, clientes, mascotas, turnos y estados:
```bash
npm run init:db
```

### 2. Iniciar el Bot de WhatsApp (Escaneo de QR)
```bash
npm run start:whatsapp
```
- **En la terminal**: Verás el código QR impreso directamente.
- **En el navegador**: También podés abrir `http://localhost:3001/qr` para escanearlo visualmente con tu celular (WhatsApp > Dispositivos Vinculados).

### 3. Iniciar el Servidor API de Turnos
```bash
npm run start:server
```
Disponible en `http://localhost:3000`.

### 4. Iniciar la Web App (Rosa y Blanco)
```bash
npm run start:app
```
Disponible en `http://localhost:5173`.

---

## 🔄 Integración con n8n

1. Iniciá n8n:
   ```bash
   npx n8n start
   ```
2. Abrí `http://localhost:5678` en tu navegador.
3. Importá el flujo prediseñado ubicado en:
   `workflows/whatsapp_booking_workflow.json`
4. ¡Listo! n8n recibirá los webhooks de los mensajes de WhatsApp entrantes y orquestará la lógica de negocio.

---

## 🗄️ Esquema de la Base de Datos (`pets_salon.db`)
- `services`: Servicios de baño, corte, tratamientos con precios y duración.
- `customers`: Clientes con teléfono y nombre.
- `pets`: Mascotas vinculadas con tamaño y notas.
- `appointments`: Turnos confirmados con fecha, hora de inicio/fin y origen (`whatsapp` o `web_app`).
- `conversation_state`: Estado de la sesión del bot conversacional.
