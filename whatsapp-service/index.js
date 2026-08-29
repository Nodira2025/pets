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
const { supabase } = require('../db/supabase');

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
  try {
    const lower = text.toLowerCase().trim();
    console.log(`🤖 Procesando bot para [${phone}] (Mensaje: "${text}")`);

    // Get or create conversation state from Supabase
    let { data: stateRow, error: stateErr } = await supabase
      .from('conversation_state')
      .select('*')
      .eq('phone', phone)
      .maybeSingle();

    if (stateErr) {
      console.error('Error fetching conversation state:', stateErr);
    }

    if (!stateRow) {
      const { data: newRow } = await supabase
        .from('conversation_state')
        .insert({ phone, step: 'initial', temp_data: {} })
        .select()
        .single();
      stateRow = newRow || { phone, step: 'initial', temp_data: {} };
    }

    let tempData = typeof stateRow.temp_data === 'string' ? JSON.parse(stateRow.temp_data || '{}') : (stateRow.temp_data || {});
    console.log(`📌 Estado actual de [${phone}]: step="${stateRow.step}"`);

    // Force reset keywords
    const isReset = lower === 'menu' || lower === 'inicio' || lower === 'reiniciar' || lower === 'cancelar' || lower === 'volver';

    // 1. Initial greeting / Menu
    if (stateRow.step === 'initial' || isReset) {
      const { data: services } = await supabase
        .from('services')
        .select('*')
        .eq('is_active', true)
        .order('id');

      let serviceList = (services || [])
        .map((s) => `*${s.id}.* ${s.name} - *$${Number(s.price).toLocaleString('es-AR')}* (${s.duration_minutes} min)`)
        .join('\n');

      const reply =
        `¡Hola ${pushName}! 🐶🛁 Te damos la bienvenida a *Pets Grooming & Spa* 💖🐾\n\n` +
        `¿En qué podemos consentir a tu perrito hoy?\n\n` +
        `${serviceList}\n\n` +
        `👉 *Respondé con el NÚMERO* del servicio que querés agendar (ej: *1*, *2*, *3* o *4*).`;

      await supabase
        .from('conversation_state')
        .update({ step: 'awaiting_service', temp_data: {} })
        .eq('phone', phone);

      return sendWhatsAppMessage(remoteJid, reply);
    }

    // 2. Step 1: Select Service
    if (stateRow.step === 'awaiting_service') {
      // Find number in message
      let serviceId = null;
      const numMatch = text.match(/\b([1-9])\b/) || text.match(/\d+/);
      if (numMatch) {
        serviceId = parseInt(numMatch[0], 10);
      }

      // Keyword fallback matching
      if (!serviceId) {
        if (lower.includes('corte') || lower.includes('estilismo') || lower.includes('higienico')) serviceId = 2;
        else if (lower.includes('medicado') || lower.includes('sensible') || lower.includes('dermatol')) serviceId = 3;
        else if (lower.includes('uña') || lower.includes('oido') || lower.includes('oreja') || lower.includes('limpieza')) serviceId = 4;
        else if (lower.includes('baño') || lower.includes('secado') || lower.includes('completo')) serviceId = 1;
      }

      let service = null;
      if (serviceId) {
        const { data: sData } = await supabase
          .from('services')
          .select('*')
          .eq('id', serviceId)
          .maybeSingle();
        service = sData;
      }

      if (!service) {
        return sendWhatsAppMessage(
          remoteJid,
          `❌ Por favor elegí una opción válida enviando solo el número de la lista (ej: *1*, *2*, *3* o *4*).\n\n*(Escribí "menu" para ver las opciones nuevamente)*`
        );
      }

      tempData.service_id = service.id;
      tempData.service_name = service.name;
      tempData.service_price = service.price;
      tempData.service_duration = service.duration_minutes;

      await supabase
        .from('conversation_state')
        .update({ step: 'awaiting_pet_info', temp_data: tempData })
        .eq('phone', phone);

      return sendWhatsAppMessage(
        remoteJid,
        `¡Genial! Elegiste *${service.name}* ✨\n\n¿Cómo se llama tu perrito, qué raza es y qué tamaño tiene? 🐕\n*(Ej: Toby, Caniche, Mediano)*`
      );
    }

    // 3. Step 2: Pet Info
    if (stateRow.step === 'awaiting_pet_info') {
      tempData.pet_info = text;
      await supabase
        .from('conversation_state')
        .update({ step: 'awaiting_date_time', temp_data: tempData })
        .eq('phone', phone);

      const tomorrow = new Date();
      tomorrow.setDate(tomorrow.getDate() + 1);
      const sampleDate = tomorrow.toISOString().split('T')[0];

      return sendWhatsAppMessage(
        remoteJid,
        `¡Anotado! 🐶\n\n¿Para qué fecha y horario te gustaría el turno?\n📅 Indicá *FECHA (AAAA-MM-DD)* y *HORA (HH:MM)*.\n*(Ej: ${sampleDate} 15:00)*`
      );
    }

    // 4. Step 3: Date and Time confirmation
    if (stateRow.step === 'awaiting_date_time') {
      // Flexible date/time parsing
      let dateStr = null;
      let timeStr = null;

      // Match YYYY-MM-DD or DD/MM/YYYY or DD-MM-YYYY
      const dateMatch = text.match(/\b\d{4}-\d{2}-\d{2}\b/) || text.match(/\b\d{1,2}[\/\-]\d{1,2}(?:[\/\-]\d{2,4})?\b/);
      // Match HH:MM
      const timeMatch = text.match(/\b\d{1,2}:\d{2}\b/);

      if (dateMatch) {
        let rawDate = dateMatch[0];
        if (rawDate.includes('/') || (rawDate.includes('-') && rawDate.split('-')[0].length < 4)) {
          const parts = rawDate.split(/[\/\-]/);
          const day = parts[0].padStart(2, '0');
          const month = parts[1].padStart(2, '0');
          const year = parts[2] ? (parts[2].length === 2 ? `20${parts[2]}` : parts[2]) : new Date().getFullYear();
          dateStr = `${year}-${month}-${day}`;
        } else {
          dateStr = rawDate;
        }
      } else if (lower.includes('hoy')) {
        dateStr = new Date().toISOString().split('T')[0];
      } else if (lower.includes('mañana')) {
        const d = new Date();
        d.setDate(d.getDate() + 1);
        dateStr = d.toISOString().split('T')[0];
      }

      if (timeMatch) {
        const [h, m] = timeMatch[0].split(':');
        timeStr = `${h.padStart(2, '0')}:${m.padStart(2, '0')}`;
      }

      if (!dateStr || !timeStr) {
        return sendWhatsAppMessage(
          remoteJid,
          `⚠️ No pudimos identificar la fecha u hora.\nPor favor escribí la fecha y horario así:\n👉 *AAAA-MM-DD HH:MM* (ej: *2026-08-30 15:00*)`
        );
      }

      // Save Customer & Pet & Appointment in Supabase
      let customerId = null;
      const cleanPhone = phone.replace(/[^0-9]/g, '');

      const { data: existingCust } = await supabase
        .from('customers')
        .select('id')
        .eq('phone', cleanPhone)
        .maybeSingle();

      if (existingCust) {
        customerId = existingCust.id;
      } else {
        const { data: newCust, error: custErr } = await supabase
          .from('customers')
          .insert({ phone: cleanPhone, full_name: pushName })
          .select('id')
          .single();
        if (custErr) throw custErr;
        customerId = newCust.id;
      }

      const { data: petRes, error: petErr } = await supabase
        .from('pets')
        .insert({
          customer_id: customerId,
          name: tempData.pet_info,
          notes: 'Registrado vía WhatsApp Bot'
        })
        .select('id')
        .single();
      if (petErr) throw petErr;

      const [sh, sm] = timeStr.split(':').map(Number);
      const endMins = sh * 60 + sm + (tempData.service_duration || 60);
      const endTime = `${String(Math.floor(endMins / 60)).padStart(2, '0')}:${String(endMins % 60).padStart(2, '0')}`;

      const { error: apptErr } = await supabase
        .from('appointments')
        .insert({
          customer_id: customerId,
          pet_id: petRes.id,
          service_id: tempData.service_id,
          appointment_date: dateStr,
          start_time: timeStr,
          end_time: endTime,
          status: 'confirmed',
          source: 'whatsapp',
          notes: `Perrito: ${tempData.pet_info}`
        });

      if (apptErr) throw apptErr;

      await supabase
        .from('conversation_state')
        .update({ step: 'initial', temp_data: {} })
        .eq('phone', phone);

      const confirmMsg =
        `🎉 *¡TURNO CONFIRMADO CON ÉXITO!* 🎉\n\n` +
        `👤 *Dueño:* ${pushName}\n` +
        `🐶 *Mascota:* ${tempData.pet_info}\n` +
        `🛁 *Servicio:* ${tempData.service_name}\n` +
        `📅 *Fecha:* ${dateStr}\n` +
        `⏰ *Horario:* ${timeStr} a ${endTime} hs\n` +
        `💵 *Total:* $${Number(tempData.service_price).toLocaleString('es-AR')}\n\n` +
        `📍 *Dirección:* Av. Principal 1234\n\n` +
        `¡Te esperamos con mucho amor para consentir a tu pichicho! 🐾💖`;

      return sendWhatsAppMessage(remoteJid, confirmMsg);
    }
  } catch (err) {
    console.error('❌ Error en handleBotConversation:', err);
    return sendWhatsAppMessage(remoteJid, `❌ Ocurrió un error inesperado al procesar tu respuesta. Por favor escribí *"menu"* para reiniciar.`);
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
          <p>El bot de la peluquería canina está activo, sincronizado y listo para responder y agendar turnos con Supabase.</p>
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

function start() {
  app.listen(PORT, () => {
    console.log(`📡 WhatsApp Service Gateway running with Supabase on http://localhost:${PORT}`);
    connectToWhatsApp();
  });
}

if (require.main === module) {
  start();
}

module.exports = {
  sendWhatsAppMessage
};
