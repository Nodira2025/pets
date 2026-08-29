require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('path');
const { supabase } = require('./db/supabase');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Serve static frontend in production if built
const webAppDist = path.join(__dirname, 'web-app', 'dist');
app.use(express.static(webAppDist));

// --- API ROUTES ---

// 1. Get all active grooming services
app.get('/api/services', async (req, res) => {
  try {
    const { data: services, error } = await supabase
      .from('services')
      .select('*')
      .eq('is_active', true)
      .order('id', { ascending: true });

    if (error) throw error;
    res.json({ success: true, services });
  } catch (error) {
    console.error('Error fetching services:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// 2. Get appointments by date (to check availability)
app.get('/api/appointments', async (req, res) => {
  try {
    const { date } = req.query;
    let query = supabase
      .from('appointments')
      .select(`
        id,
        appointment_date,
        start_time,
        end_time,
        status,
        source,
        notes,
        customers ( phone, full_name ),
        pets ( name ),
        services ( name )
      `)
      .neq('status', 'cancelled')
      .order('appointment_date', { ascending: true })
      .order('start_time', { ascending: true });

    if (date) {
      query = query.eq('appointment_date', date);
    }

    const { data, error } = await query;
    if (error) throw error;

    const appointments = (data || []).map(appt => ({
      id: appt.id,
      appointment_date: appt.appointment_date,
      start_time: appt.start_time,
      end_time: appt.end_time,
      status: appt.status,
      source: appt.source,
      notes: appt.notes,
      service_name: appt.services?.name || 'Servicio',
      customer_name: appt.customers?.full_name || 'Cliente',
      phone: appt.customers?.phone || '',
      pet_name: appt.pets?.name || 'Mascota'
    }));

    res.json({ success: true, appointments });
  } catch (error) {
    console.error('Error fetching appointments:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// 3. Create appointment (from Web App or n8n/Bot)
app.post('/api/appointments', async (req, res) => {
  try {
    const {
      phone,
      customer_name,
      pet_name,
      pet_breed,
      pet_size,
      service_id,
      appointment_date,
      start_time,
      notes,
      source = 'web_app'
    } = req.body;

    const cleanPhone = phone ? String(phone).replace(/[^0-9]/g, '') : '';

    if (!cleanPhone || !service_id || !appointment_date || !start_time) {
      return res.status(400).json({
        success: false,
        error: 'Faltan campos obligatorios (teléfono, servicio, fecha, hora).'
      });
    }

    // Check service & duration
    const { data: service, error: sErr } = await supabase
      .from('services')
      .select('*')
      .eq('id', Number(service_id))
      .single();

    if (sErr || !service) {
      return res.status(404).json({ success: false, error: 'Servicio no encontrado.' });
    }

    // Calculate end time
    const [startHour, startMin] = start_time.split(':').map(Number);
    const startTotalMinutes = startHour * 60 + startMin;
    const endTotalMinutes = startTotalMinutes + (service.duration_minutes || 60);
    const endHour = String(Math.floor(endTotalMinutes / 60)).padStart(2, '0');
    const endMin = String(endTotalMinutes % 60).padStart(2, '0');
    const end_time = `${endHour}:${endMin}`;

    // Conflict detection in Supabase
    const { data: existingAppts, error: cErr } = await supabase
      .from('appointments')
      .select('id, start_time, end_time')
      .eq('appointment_date', appointment_date)
      .neq('status', 'cancelled');

    if (cErr) throw cErr;

    const hasConflict = (existingAppts || []).some(appt => {
      return !(end_time <= appt.start_time || start_time >= appt.end_time);
    });

    if (hasConflict) {
      return res.status(409).json({
        success: false,
        error: 'Ese horario ya se encuentra ocupado. Por favor seleccioná otro turno.'
      });
    }

    // Insert or update customer
    let customerId = null;
    const { data: existingCust } = await supabase
      .from('customers')
      .select('id')
      .eq('phone', cleanPhone)
      .maybeSingle();

    if (existingCust) {
      customerId = existingCust.id;
      if (customer_name) {
        await supabase.from('customers').update({ full_name: customer_name }).eq('id', customerId);
      }
    } else {
      const { data: newCust, error: custErr } = await supabase
        .from('customers')
        .insert({ phone: cleanPhone, full_name: customer_name || 'Cliente' })
        .select('id')
        .single();
      if (custErr) throw custErr;
      customerId = newCust.id;
    }

    // Insert or find pet
    let petId = null;
    if (pet_name) {
      const { data: existingPet } = await supabase
        .from('pets')
        .select('id')
        .eq('customer_id', customerId)
        .ilike('name', pet_name.trim())
        .maybeSingle();

      if (existingPet) {
        petId = existingPet.id;
      } else {
        const { data: newPet, error: petErr } = await supabase
          .from('pets')
          .insert({
            customer_id: customerId,
            name: pet_name.trim(),
            breed: pet_breed || '',
            size: pet_size || 'medium'
          })
          .select('id')
          .single();
        if (petErr) throw petErr;
        petId = newPet.id;
      }
    }

    // Insert Appointment
    const { data: newAppt, error: apptErr } = await supabase
      .from('appointments')
      .insert({
        customer_id: customerId,
        pet_id: petId,
        service_id: Number(service_id),
        appointment_date,
        start_time,
        end_time,
        status: 'confirmed',
        source,
        notes: notes || ''
      })
      .select('id')
      .single();

    if (apptErr) throw apptErr;

    res.json({
      success: true,
      appointment_id: newAppt.id,
      message: 'Turno confirmado exitosamente',
      details: {
        customer_name,
        pet_name,
        service: service.name,
        date: appointment_date,
        start_time,
        end_time,
        price: service.price
      }
    });
  } catch (error) {
    console.error('Error creating appointment:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

const { META_VERIFY_TOKEN, handleMetaBotConversation } = require('./whatsapp-service/meta-cloud-api');

// 5. Meta WhatsApp Cloud API Webhook Verification (GET)
app.get('/webhook/whatsapp', (req, res) => {
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];

  if (mode && token) {
    if (mode === 'subscribe' && token === META_VERIFY_TOKEN) {
      console.log('✅ Webhook de WhatsApp Meta verificado con éxito!');
      return res.status(200).send(challenge);
    } else {
      console.warn('❌ Token de verificación de webhook incorrecto.');
      return res.sendStatus(403);
    }
  }
  res.sendStatus(400);
});

// 6. Meta WhatsApp Cloud API Message Receiver (POST)
app.post('/webhook/whatsapp', async (req, res) => {
  try {
    const body = req.body;

    if (body.object) {
      const entry = body.entry?.[0];
      const changes = entry?.changes?.[0];
      const value = changes?.value;
      const message = value?.messages?.[0];
      const contact = value?.contacts?.[0];

      if (message) {
        const phone = message.from;
        const pushName = contact?.profile?.name || 'Cliente';

        let text = '';
        if (message.type === 'text') {
          text = message.text.body;
        } else if (message.type === 'interactive') {
          text = message.interactive?.button_reply?.title || message.interactive?.list_reply?.title || '';
        } else if (message.type === 'button') {
          text = message.button?.text || '';
        }

        if (text) {
          // Process message asynchronously
          handleMetaBotConversation(phone, pushName, text).catch(err => {
            console.error('Error in async Meta conversation handling:', err);
          });
        }
      }

      // Always return 200 to Meta immediately
      return res.status(200).send('EVENT_RECEIVED');
    }

    res.sendStatus(404);
  } catch (err) {
    console.error('Error receiving Meta webhook:', err);
    res.status(200).send('EVENT_RECEIVED');
  }
});

function start() {
  app.listen(PORT, () => {
    console.log(`🚀 Pet Grooming Backend Server running with Supabase at http://localhost:${PORT}`);
  });
}

if (require.main === module) {
  start();
}

module.exports = app;
