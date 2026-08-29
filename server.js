require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('path');
const { getDb, initDb } = require('./db/db');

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
    const db = await getDb();
    const services = db.queryAll('SELECT * FROM services WHERE is_active = 1 ORDER BY id ASC');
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
    const db = await getDb();
    let query = `
      SELECT a.*, c.phone, c.full_name as customer_name, p.name as pet_name, s.name as service_name
      FROM appointments a
      JOIN customers c ON a.customer_id = c.id
      LEFT JOIN pets p ON a.pet_id = p.id
      JOIN services s ON a.service_id = s.id
    `;
    const params = [];
    if (date) {
      query += ' WHERE a.appointment_date = ? AND a.status != "cancelled"';
      params.push(date);
    }
    query += ' ORDER BY a.appointment_date ASC, a.start_time ASC';

    const appointments = db.queryAll(query, params);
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

    if (!phone || !service_id || !appointment_date || !start_time) {
      return res.status(400).json({
        success: false,
        error: 'Faltan campos obligatorios (teléfono, servicio, fecha, hora).'
      });
    }

    const db = await getDb();

    // Check service & calculate duration
    const service = db.queryOne('SELECT * FROM services WHERE id = ?', [service_id]);
    if (!service) {
      return res.status(404).json({ success: false, error: 'Servicio no encontrado.' });
    }

    // Calculate end time
    const [startHour, startMin] = start_time.split(':').map(Number);
    const startTotalMinutes = startHour * 60 + startMin;
    const endTotalMinutes = startTotalMinutes + service.duration_minutes;
    const endHour = String(Math.floor(endTotalMinutes / 60)).padStart(2, '0');
    const endMin = String(endTotalMinutes % 60).padStart(2, '0');
    const end_time = `${endHour}:${endMin}`;

    // Conflict detection
    const conflict = db.queryOne(`
      SELECT id FROM appointments 
      WHERE appointment_date = ? 
        AND status != 'cancelled'
        AND NOT (end_time <= ? OR start_time >= ?)
    `, [appointment_date, start_time, end_time]);

    if (conflict) {
      return res.status(409).json({
        success: false,
        error: 'Ese horario ya se encuentra ocupado. Por favor seleccioná otro turno.'
      });
    }

    // Insert or update customer
    let customer = db.queryOne('SELECT id FROM customers WHERE phone = ?', [phone]);
    if (!customer) {
      const result = db.runSql('INSERT INTO customers (phone, full_name) VALUES (?, ?)', [phone, customer_name || 'Cliente']);
      customer = { id: result.lastInsertRowid };
    } else if (customer_name) {
      db.runSql('UPDATE customers SET full_name = ? WHERE id = ?', [customer_name, customer.id]);
    }

    // Insert or find pet
    let petId = null;
    if (pet_name) {
      let pet = db.queryOne('SELECT id FROM pets WHERE customer_id = ? AND name = ?', [customer.id, pet_name]);
      if (!pet) {
        const petRes = db.runSql('INSERT INTO pets (customer_id, name, breed, size) VALUES (?, ?, ?, ?)', [
          customer.id,
          pet_name,
          pet_breed || '',
          pet_size || 'medium'
        ]);
        petId = petRes.lastInsertRowid;
      } else {
        petId = pet.id;
      }
    }

    // Insert Appointment
    const apptInsert = db.runSql(`
      INSERT INTO appointments (customer_id, pet_id, service_id, appointment_date, start_time, end_time, status, source, notes)
      VALUES (?, ?, ?, ?, ?, ?, 'confirmed', ?, ?)
    `, [customer.id, petId, service_id, appointment_date, start_time, end_time, source, notes || '']);

    res.json({
      success: true,
      appointment_id: apptInsert.lastInsertRowid,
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

// 4. General system status
app.get('/api/status', (req, res) => {
  res.json({
    success: true,
    name: 'Pet Grooming Salon API',
    status: 'online',
    timestamp: new Date().toISOString()
  });
});

async function start() {
  await initDb();
  app.listen(PORT, () => {
    console.log(`🚀 Pet Grooming Backend Server running at http://localhost:${PORT}`);
  });
}

if (require.main === module) {
  start();
}

module.exports = app;
