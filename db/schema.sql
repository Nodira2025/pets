-- Database Schema: Pet Grooming Salon (SQLite)

CREATE TABLE IF NOT EXISTS services (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    description TEXT,
    duration_minutes INTEGER NOT NULL DEFAULT 60,
    price REAL NOT NULL,
    is_active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS customers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    phone TEXT NOT NULL UNIQUE,
    full_name TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS pets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    customer_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    breed TEXT,
    size TEXT CHECK(size IN ('small', 'medium', 'large', 'giant')),
    notes TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS appointments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    customer_id INTEGER NOT NULL,
    pet_id INTEGER,
    service_id INTEGER NOT NULL,
    appointment_date TEXT NOT NULL, -- YYYY-MM-DD
    start_time TEXT NOT NULL,       -- HH:MM
    end_time TEXT NOT NULL,         -- HH:MM
    status TEXT NOT NULL DEFAULT 'confirmed' CHECK(status IN ('pending', 'confirmed', 'completed', 'cancelled')),
    source TEXT DEFAULT 'whatsapp' CHECK(source IN ('whatsapp', 'web_app', 'manual')),
    notes TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (customer_id) REFERENCES customers(id),
    FOREIGN KEY (pet_id) REFERENCES pets(id),
    FOREIGN KEY (service_id) REFERENCES services(id)
);

CREATE TABLE IF NOT EXISTS conversation_state (
    phone TEXT PRIMARY KEY,
    step TEXT NOT NULL DEFAULT 'initial',
    temp_data TEXT, -- JSON payload for wizard steps
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Seed basic services if empty
INSERT OR IGNORE INTO services (id, name, description, duration_minutes, price) VALUES
(1, 'Baño y Secado Completo', 'Incluye baño con shampoo premium, secado profesional, cepillado y perfume.', 60, 15000),
(2, 'Baño + Corte Higiénico / Estilismo', 'Baño completo + corte de raza o deslanado + corte higiénico.', 90, 22000),
(3, 'Baño Medicado / Piel Sensible', 'Tratamiento hipoalergénico con productos dermatológicos específicos.', 60, 18000),
(4, 'Corte de Uñas y Limpieza de Oídos', 'Servicio exprés de higiene y cuidado básico.', 30, 8000);
