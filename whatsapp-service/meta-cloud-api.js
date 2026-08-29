require('dotenv').config();
const { supabase } = require('../db/supabase');

const META_ACCESS_TOKEN = process.env.META_ACCESS_TOKEN || '';
const META_PHONE_NUMBER_ID = process.env.META_PHONE_NUMBER_ID || '';
const META_VERIFY_TOKEN = process.env.META_VERIFY_TOKEN || 'pets_salon_secret_token_2026';

/**
 * Send a WhatsApp text message via official Meta Cloud API
 */
async function sendMetaMessage(to, text) {
  if (!META_ACCESS_TOKEN || !META_PHONE_NUMBER_ID) {
    console.warn('⚠️ Meta Cloud API credentials not configured yet (META_ACCESS_TOKEN or META_PHONE_NUMBER_ID missing).');
    return false;
  }

  const cleanTo = String(to).replace(/[^0-9]/g, '');
  const url = `https://graph.facebook.com/v21.0/${META_PHONE_NUMBER_ID}/messages`;

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${META_ACCESS_TOKEN}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: cleanTo,
        type: 'text',
        text: { body: text }
      })
    });

    const data = await res.json();
    if (!res.ok) {
      console.error('❌ Error sending message via Meta Cloud API:', data);
      return false;
    }

    console.log(`📤 Mensaje oficial de Meta enviado a ${cleanTo}: "${text.slice(0, 40)}..."`);
    return true;
  } catch (err) {
    console.error('❌ Network error sending Meta message:', err.message);
    return false;
  }
}

/**
 * Handle conversational flow for incoming Meta messages
 */
async function handleMetaBotConversation(phone, pushName, text) {
  try {
    const lower = text.toLowerCase().trim();
    const cleanPhone = String(phone).replace(/[^0-9]/g, '');
    console.log(`🤖 [Meta Cloud API] Mensaje de ${pushName} (${cleanPhone}): "${text}"`);

    // Get or create conversation state from Supabase
    let { data: stateRow } = await supabase
      .from('conversation_state')
      .select('*')
      .eq('phone', cleanPhone)
      .maybeSingle();

    if (!stateRow) {
      const { data: newRow } = await supabase
        .from('conversation_state')
        .insert({ phone: cleanPhone, step: 'initial', temp_data: {} })
        .select()
        .single();
      stateRow = newRow || { phone: cleanPhone, step: 'initial', temp_data: {} };
    }

    let tempData = typeof stateRow.temp_data === 'string' ? JSON.parse(stateRow.temp_data || '{}') : (stateRow.temp_data || {});

    // Force reset
    const isReset = lower === 'menu' || lower === 'inicio' || lower === 'reiniciar' || lower === 'cancelar';

    // 1. Initial Menu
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
        .eq('phone', cleanPhone);

      return sendMetaMessage(cleanPhone, reply);
    }

    // 2. Step 1: Select Service
    if (stateRow.step === 'awaiting_service') {
      let serviceId = null;
      const numMatch = text.match(/\b([1-9])\b/) || text.match(/\d+/);
      if (numMatch) {
        serviceId = parseInt(numMatch[0], 10);
      }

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
        return sendMetaMessage(
          cleanPhone,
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
        .eq('phone', cleanPhone);

      return sendMetaMessage(
        cleanPhone,
        `¡Genial! Elegiste *${service.name}* ✨\n\n¿Cómo se llama tu perrito, qué raza es y qué tamaño tiene? 🐕\n*(Ej: Toby, Caniche, Mediano)*`
      );
    }

    // 3. Step 2: Pet Info
    if (stateRow.step === 'awaiting_pet_info') {
      tempData.pet_info = text;
      await supabase
        .from('conversation_state')
        .update({ step: 'awaiting_date_time', temp_data: tempData })
        .eq('phone', cleanPhone);

      const tomorrow = new Date();
      tomorrow.setDate(tomorrow.getDate() + 1);
      const sampleDate = tomorrow.toISOString().split('T')[0];

      return sendMetaMessage(
        cleanPhone,
        `¡Anotado! 🐶\n\n¿Para qué fecha y horario te gustaría el turno?\n📅 Indicá *FECHA (AAAA-MM-DD)* y *HORA (HH:MM)*.\n*(Ej: ${sampleDate} 15:00)*`
      );
    }

    // 4. Step 3: Date and Time confirmation
    if (stateRow.step === 'awaiting_date_time') {
      let dateStr = null;
      let timeStr = null;

      const dateMatch = text.match(/\b\d{4}-\d{2}-\d{2}\b/) || text.match(/\b\d{1,2}[\/\-]\d{1,2}(?:[\/\-]\d{2,4})?\b/);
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
        return sendMetaMessage(
          cleanPhone,
          `⚠️ No pudimos identificar la fecha u hora.\nPor favor escribí la fecha y horario así:\n👉 *AAAA-MM-DD HH:MM* (ej: *2026-08-30 15:00*)`
        );
      }

      // Save to Supabase
      let customerId = null;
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
          notes: 'Registrado vía Meta Cloud API'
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
        .eq('phone', cleanPhone);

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

      return sendMetaMessage(cleanPhone, confirmMsg);
    }
  } catch (err) {
    console.error('❌ Error en handleMetaBotConversation:', err);
  }
}

module.exports = {
  META_VERIFY_TOKEN,
  sendMetaMessage,
  handleMetaBotConversation
};
