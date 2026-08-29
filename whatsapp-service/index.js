require('dotenv').config();
const {
  default: makeWASocket,
  useMultiFileAuthState,
  DisconnectReason,
  fetchLatestBaileysVersion,
  proto
} = require('@whiskeysockets/baileys');
const pino = require('pino');
const qrcodeTerminal = require('qrcode-terminal');
const QRCode = require('qrcode');
const NodeCache = require('node-cache');
const express = require('express');
const path = require('path');
const fs = require('fs');
const { getDb, initDb } = require('../db/db');

const app = express();
app.use(express.json());

const PORT = process.env.WHATSAPP_PORT || 3001;
const N8N_WEBHOOK_URL = process.env.N8N_WEBHOOK_URL || 'http://localhost:5678/webhook/whatsapp';

let sock = null;
let qrCodeData = null;
let connectionState = 'DISCONNECTED'; // 'DISCONNECTED' | 'QR_READY' | 'CONNECTED'

// Cache to handle message retries and prevent "Waiting for this message" delays
const msgRetryCounterCache = new NodeCache();
const messageStore = new Map();

const authFolder = path.join(__dirname, 'auth_info_baileys');

function extractMessageText(msg) {
  if (!msg || !msg.message) return '';
  const m = msg.message;

  // Unpack ephemeral or view once wrapper if present
  const content =
    m.ephemeralMessage?.message ||
    m.viewOnceMessage?.message ||
    m.viewOnceMessageV2?.message ||
    m.documentWithCaptionMessage?.message ||
    m;

  return (
    content.conversation ||
    content.extendedTextMessage?.text ||
    content.imageMessage?.caption ||
    content.videoMessage?.caption ||
    content.documentMessage?.caption ||
    content.buttonsResponseMessage?.selectedButtonId ||
    content.listResponseMessage?.singleSelectReply?.selectedRowId ||
    content.templateButtonReplyMessage?.selectedId ||
    content.interactiveResponseMessage?.body?.text ||
    ''
  ).trim();
}

async function connectToWhatsApp() {
  const { state, saveCreds } = await useMultiFileAuthState(authFolder);
  const { version, isLatest } = await fetchLatestBaileysVersion();
  console.log(`Usando Baileys v${version.join('.')}, isLatest: ${isLatest}`);

  sock = makeWASocket({
    version,
    auth: state,
    printQRInTerminal: false,
    logger: pino({ level: 'silent' }),
    browser: ['Pets Grooming Spa', 'Chrome', '120.0.6099.109'],
    msgRetryCounterCache,
    generateHighQualityLinkPreview: true,
    syncFullHistory: false,
    markOnlineOnConnect: true,
    defaultQueryTimeoutMs: undefined,
    getMessage: async (key) => {
      const msg = messageStore.get(key.id);
      return msg ? msg.message : proto.Message.fromObject({});
    }
  });

  sock.ev.on('creds.update', saveCreds);

  sock.ev.on('connection.update', async (update) => {
    const { connection, lastDisconnect, qr } = update;

    if (qr) {
      qrCodeData = qr;
      connectionState = 'QR_READY';
      console.log('\n======================================================');
      console.log('📱 ESCANEÁ ESTE CÓDIGO QR CON TU WHATSAPP (Dispositivos vinculados):');
      console.log('======================================================\n');
      qrcodeTerminal.generate(qr, { small: true });
      console.log(`\nO abrilo en tu navegador: http://localhost:${PORT}/qr\n`);
    }

    if (connection === 'close') {
      const statusCode = (lastDisconnect?.error)?.output?.statusCode;
      const shouldReconnect = statusCode !== DisconnectReason.loggedOut;
      connectionState = 'DISCONNECTED';
      qrCodeData = null;
      console.log(`Conexión cerrada (status: ${statusCode}). Reconectando: ${shouldReconnect}`);
      if (shouldReconnect) {
        setTimeout(connectToWhatsApp, 3000);
      } else {
        console.log('⚠️ Sesión cerrada por el usuario. Eliminando credenciales antiguas para generar nuevo QR...');
        try {
          fs.rmSync(authFolder, { recursive: true, force: true });
        } catch (e) {}
        setTimeout(connectToWhatsApp, 2000);
      }
    } else if (connection === 'open') {
      connectionState = 'CONNECTED';
      qrCodeData = null;
      console.log('\n======================================================');
      console.log('✅ ¡WHATSAPP CONECTADO Y SINCRONIZADO EXITOSAMENTE!');
      console.log('======================================================\n');
    }
  });

  sock.ev.on('messages.upsert', async ({ messages, type }) => {
    if (type !== 'notify') return;

    for (const msg of messages) {
      if (!msg.message) continue;

      // Store in memory for retry resolution
      if (msg.key && msg.key.id) {
        messageStore.set(msg.key.id, msg);
        // Keep messageStore trimmed
        if (messageStore.size > 500) {
          const firstKey = messageStore.keys().next().value;
          messageStore.delete(firstKey);
        }
      }

      // Ignore messages sent by bot itself
      if (msg.key.fromMe) continue;

      const remoteJid = msg.key.remoteJid;
      if (!remoteJid || remoteJid.endsWith('@g.us') || remoteJid === 'status@broadcast') continue;

      // Send read receipt
      try {
        await sock.readMessages([msg.key]);
      } catch (err) {}

      const phone = remoteJid.replace('@s.whatsapp.net', '');
      const pushName = msg.pushName || 'Cliente';
      const text = extractMessageText(msg);

      if (!text) {
        console.log(`ℹ️ Mensaje no textual o procesando claves con ${phone}`);
        continue;
      }

      console.log(`📩 Mensaje recibido de ${pushName} (${phone}): "${text}"`);

      // 1. Forward to n8n if available
      let handledByN8n = false;
      try {
        const fetch = (...args) => import('node-fetch').then(({default: fetch}) => fetch(...args));
        const res = await fetch(N8N_WEBHOOK_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            phone,
            pushName,
            text,
            remoteJid,
            timestamp: msg.messageTimestamp
          }),
          timeout: 2500
        });
        if (res.ok) {
          handledByN8n = true;
          console.log('➡️ Mensaje procesado por n8n webhook.');
        }
      } catch (err) {
        // n8n not running or webhook not active
      }

      // 2. Built-in Smart Bot fallback for instant response
      if (!handledByN8n) {
        await handleBotConversation(phone, pushName, text, remoteJid);
      }
    }
  });
}

// Built-in intelligent conversational flow
async function handleBotConversation(phone, pushName, text, remoteJid) {
  const db = await getDb();
  const lower = text.toLowerCase().trim();

  // Get or create conversation state
  let stateRow = db.queryOne('SELECT * FROM conversation_state WHERE phone = ?', [phone]);
  if (!stateRow) {
    db.runSql('INSERT INTO conversation_state (phone, step, temp_data) VALUES (?, "initial", "{}")', [phone]);
    stateRow = { phone, step: 'initial', temp_data: '{}' };
  }

  let tempData = JSON.parse(stateRow.temp_data || '{}');

  // Handle Menu / Reset
  if (
    lower.includes('hola') ||
    lower.includes('buen') ||
    lower.includes('menu') ||
    lower.includes('inicio') ||
    lower.includes('turno') ||
    lower.includes('precio') ||
    stateRow.step === 'initial'
  ) {
    const services = db.queryAll('SELECT * FROM services WHERE is_active = 1');
    let serviceList = services
      .map((s) => `*${s.id}.* ${s.name} - *$${s.price.toLocaleString('es-AR')}* (${s.duration_minutes} min)`)
      .join('\n');

    const reply =
      `¡Hola ${pushName}! 🐶🛁 Te damos la bienvenida a *Pets Grooming & Spa* 💖🐾\n\n` +
      `¿En qué podemos consentir a tu perrito hoy?\n\n` +
      `${serviceList}\n\n` +
      `👉 *Respondé con el NÚMERO* del servicio que querés agendar (ej: *1*).`;

    db.runSql('UPDATE conversation_state SET step = "awaiting_service", temp_data = "{}" WHERE phone = ?', [phone]);
    return sendWhatsAppMessage(remoteJid, reply);
  }

  // Step 1: Select Service
  if (stateRow.step === 'awaiting_service') {
    const serviceId = parseInt(text.trim(), 10);
    const service = db.queryOne('SELECT * FROM services WHERE id = ?', [serviceId]);

    if (!service) {
      return sendWhatsAppMessage(
        remoteJid,
        `❌ Por favor elegí una opción válida enviando solo el número de la lista (ej: 1, 2, 3 o 4).`
      );
    }

    tempData.service_id = service.id;
    tempData.service_name = service.name;
    tempData.service_price = service.price;
    tempData.service_duration = service.duration_minutes;

    db.runSql('UPDATE conversation_state SET step = "awaiting_pet_info", temp_data = ? WHERE phone = ?', [
      JSON.stringify(tempData),
      phone
    ]);

    return sendWhatsAppMessage(
      remoteJid,
      `¡Genial! Elegiste *${service.name}* ✨\n\n¿Cómo se llama tu perrito, qué raza es y qué tamaño tiene? 🐕\n*(Ej: Toby, Caniche, Chico)*`
    );
  }

  // Step 2: Pet Info
  if (stateRow.step === 'awaiting_pet_info') {
    tempData.pet_info = text;
    db.runSql('UPDATE conversation_state SET step = "awaiting_date_time", temp_data = ? WHERE phone = ?', [
      JSON.stringify(tempData),
      phone
    ]);

    const today = new Date().toISOString().split('T')[0];
    return sendWhatsAppMessage(
      remoteJid,
      `¡Anotado! 🐶\n\n¿Para qué fecha y horario te gustaría el turno?\n📅 Indicá *FECHA (AAAA-MM-DD)* y *HORA (HH:MM)*.\n*(Ej: ${today} 15:30)*`
    );
  }

  // Step 3: Date and Time confirmation
  if (stateRow.step === 'awaiting_date_time') {
    const parts = text.trim().split(/\s+/);
    let dateStr = parts[0];
    let timeStr = parts[1];

    if (!dateStr || !timeStr || !timeStr.includes(':')) {
      return sendWhatsAppMessage(
        remoteJid,
        `⚠️ Por favor ingresá la fecha y la hora separadas por un espacio.\n*(Ejemplo: 2026-08-30 15:00)*`
      );
    }

    // Save Customer & Pet & Appointment
    try {
      let customer = db.queryOne('SELECT id FROM customers WHERE phone = ?', [phone]);
      if (!customer) {
        const res = db.runSql('INSERT INTO customers (phone, full_name) VALUES (?, ?)', [phone, pushName]);
        customer = { id: res.lastInsertRowid };
      }

      let petRes = db.runSql(
        'INSERT INTO pets (customer_id, name, notes) VALUES (?, ?, ?)',
        [customer.id, tempData.pet_info, 'Registrado vía WhatsApp Bot']
      );

      const [sh, sm] = timeStr.split(':').map(Number);
      const endMins = sh * 60 + sm + (tempData.service_duration || 60);
      const endTime = `${String(Math.floor(endMins / 60)).padStart(2, '0')}:${String(endMins % 60).padStart(2, '0')}`;

      db.runSql(
        `INSERT INTO appointments (customer_id, pet_id, service_id, appointment_date, start_time, end_time, status, source, notes)
         VALUES (?, ?, ?, ?, ?, ?, 'confirmed', 'whatsapp', ?)`,
        [customer.id, petRes.lastInsertRowid, tempData.service_id, dateStr, timeStr, endTime, `Perrito: ${tempData.pet_info}`]
      );

      db.runSql('UPDATE conversation_state SET step = "initial", temp_data = "{}" WHERE phone = ?', [phone]);

      const confirmMsg =
        `🎉 *¡TURNO CONFIRMADO CON ÉXITO!* 🎉\n\n` +
        `👤 *Dueño:* ${pushName}\n` +
        `🐶 *Mascota:* ${tempData.pet_info}\n` +
        `🛁 *Servicio:* ${tempData.service_name}\n` +
        `📅 *Fecha:* ${dateStr}\n` +
        `⏰ *Horario:* ${timeStr} a ${endTime} hs\n` +
        `💵 *Total:* $${tempData.service_price.toLocaleString('es-AR')}\n\n` +
        `📍 *Dirección:* Av. Principal 1234\n\n` +
        `¡Te esperamos con mucho amor para consentir a tu pichicho! 🐾💖`;

      return sendWhatsAppMessage(remoteJid, confirmMsg);
    } catch (err) {
      console.error('Error saving bot appointment:', err);
      return sendWhatsAppMessage(remoteJid, `❌ Hubo un error al reservar el turno. Por favor intentá nuevamente.`);
    }
  }
}

async function sendWhatsAppMessage(to, message) {
  if (!sock || connectionState !== 'CONNECTED') {
    console.warn('⚠️ WhatsApp no está conectado actualmente. Mensaje no enviado:', message);
    return false;
  }

  const jid = to.includes('@') ? to : `${to}@s.whatsapp.net`;
  await sock.sendMessage(jid, { text: message });
  console.log(`📤 Mensaje enviado a ${to}: "${message}"`);
  return true;
}

// REST Endpoints
app.get('/status', (req, res) => {
  res.json({
    status: connectionState,
    qrAvailable: !!qrCodeData
  });
});

app.get('/qr', async (req, res) => {
  if (connectionState === 'CONNECTED') {
    return res.send(`
      <!DOCTYPE html>
      <html>
      <head>
        <title>WhatsApp Bot - Conectado</title>
        <meta charset="utf-8">
        <style>
          body { font-family: system-ui, sans-serif; background: #fdf2f8; color: #831843; display: flex; align-items: center; justify-content: center; height: 100vh; margin: 0; }
          .card { background: white; padding: 2rem; border-radius: 1.5rem; box-shadow: 0 10px 25px rgba(236,72,153,0.15); text-align: center; max-width: 400px; border: 2px solid #fbcfe8; }
          .icon { font-size: 3rem; margin-bottom: 1rem; }
          h1 { margin: 0 0 0.5rem; color: #db2777; font-size: 1.5rem; }
          p { color: #4b5563; font-size: 0.95rem; line-height: 1.5; }
        </style>
      </head>
      <body>
        <div class="card">
          <div class="icon">✅💖</div>
          <h1>WhatsApp Conectado</h1>
          <p>El bot de la peluquería canina está activo, sincronizado y listo para responder y agendar turnos.</p>
        </div>
      </body>
      </html>
    `);
  }

  if (!qrCodeData) {
    return res.send(`
      <!DOCTYPE html>
      <html>
      <head>
        <title>WhatsApp Bot - Inicializando</title>
        <meta http-equiv="refresh" content="3">
        <style>
          body { font-family: system-ui, sans-serif; background: #fdf2f8; color: #831843; display: flex; align-items: center; justify-content: center; height: 100vh; margin: 0; }
          .card { background: white; padding: 2rem; border-radius: 1.5rem; text-align: center; max-width: 380px; border: 2px solid #fbcfe8; }
        </style>
      </head>
      <body>
        <div class="card">
          <h2 style="color: #db2777;">Generando Código QR...</h2>
          <p style="color: #6b7280;">Aguardá unos segundos mientras se conecta al socket de WhatsApp.</p>
        </div>
      </body>
      </html>
    `);
  }

  const qrImage = await QRCode.toDataURL(qrCodeData);
  res.send(`
    <!DOCTYPE html>
    <html>
    <head>
      <title>Escanear QR WhatsApp - Pets Grooming</title>
      <meta charset="utf-8">
      <meta http-equiv="refresh" content="8">
      <style>
        body { font-family: system-ui, sans-serif; background: #fdf2f8; color: #831843; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; }
        .card { background: white; padding: 2.5rem; border-radius: 1.5rem; box-shadow: 0 20px 30px rgba(236,72,153,0.15); text-align: center; max-width: 420px; border: 2px solid #fbcfe8; }
        h1 { color: #db2777; margin-top: 0; font-size: 1.5rem; }
        p { color: #4b5563; font-size: 0.95rem; line-height: 1.5; }
        img { width: 260px; height: 260px; margin: 1.5rem 0; border: 4px solid #f472b6; border-radius: 1rem; padding: 0.5rem; background: white; }
        .badge { background: #fce7f3; color: #be185d; padding: 0.4rem 0.8rem; border-radius: 9999px; font-weight: bold; font-size: 0.85rem; display: inline-block; }
      </style>
    </head>
    <body>
      <div class="card">
        <span class="badge">🐾 Pets Grooming Bot</span>
        <h1>Escanear Código QR</h1>
        <p>Abrí WhatsApp en tu celular > <b>Dispositivos vinculados</b> > <b>Vincular un dispositivo</b> y apuntá tu cámara aquí:</p>
        <img src="${qrImage}" alt="QR WhatsApp" />
        <p><small>La página se actualiza automáticamente cada 8 segundos.</small></p>
      </div>
    </body>
    </html>
  `);
});

app.post('/send', async (req, res) => {
  const { to, message } = req.body;
  if (!to || !message) {
    return res.status(400).json({ success: false, error: 'Missing "to" or "message" fields' });
  }

  const success = await sendWhatsAppMessage(to, message);
  res.json({ success });
});

async function start() {
  await initDb();
  app.listen(PORT, () => {
    console.log(`📡 WhatsApp Service Gateway running on http://localhost:${PORT}`);
    connectToWhatsApp();
  });
}

if (require.main === module) {
  start();
}

module.exports = {
  sendWhatsAppMessage
};
