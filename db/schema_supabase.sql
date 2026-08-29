-- Supabase PostgreSQL Schema for Pets Grooming Salon

-- 1. Services Table
CREATE TABLE IF NOT EXISTS public.services (
    id BIGSERIAL PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT,
    duration_minutes INTEGER NOT NULL DEFAULT 60,
    price NUMERIC(10,2) NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- 2. Customers Table
CREATE TABLE IF NOT EXISTS public.customers (
    id BIGSERIAL PRIMARY KEY,
    phone TEXT NOT NULL UNIQUE,
    full_name TEXT,
    created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- 3. Pets Table
CREATE TABLE IF NOT EXISTS public.pets (
    id BIGSERIAL PRIMARY KEY,
    customer_id BIGINT NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    breed TEXT,
    size TEXT CHECK (size IN ('small', 'medium', 'large', 'giant')),
    notes TEXT,
    created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- 4. Appointments Table
CREATE TABLE IF NOT EXISTS public.appointments (
    id BIGSERIAL PRIMARY KEY,
    customer_id BIGINT NOT NULL REFERENCES public.customers(id),
    pet_id BIGINT REFERENCES public.pets(id),
    service_id BIGINT NOT NULL REFERENCES public.services(id),
    appointment_date DATE NOT NULL,
    start_time VARCHAR(10) NOT NULL,
    end_time VARCHAR(10) NOT NULL,
    status TEXT NOT NULL DEFAULT 'confirmed' CHECK (status IN ('pending', 'confirmed', 'completed', 'cancelled')),
    source TEXT DEFAULT 'web_app' CHECK (source IN ('whatsapp', 'web_app', 'manual')),
    notes TEXT,
    created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- 5. Conversation State Table (for WhatsApp bot)
CREATE TABLE IF NOT EXISTS public.conversation_state (
    phone TEXT PRIMARY KEY,
    step TEXT NOT NULL DEFAULT 'initial',
    temp_data JSONB,
    updated_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- Seed basic services if table is empty
INSERT INTO public.services (id, name, description, duration_minutes, price, is_active)
VALUES
(1, 'Baño y Secado Completo', 'Incluye baño con shampoo premium, secado profesional, cepillado y perfume.', 60, 15000, true),
(2, 'Baño + Corte Higiénico / Estilismo', 'Baño completo + corte de raza o deslanado + corte higiénico.', 90, 22000, true),
(3, 'Baño Medicado / Piel Sensible', 'Tratamiento hipoalergénico con productos dermatológicos específicos.', 60, 18000, true),
(4, 'Corte de Uñas y Limpieza de Oídos', 'Servicio exprés de higiene y cuidado básico.', 30, 8000, true)
ON CONFLICT (id) DO NOTHING;

SELECT setval(pg_get_serial_sequence('public.services', 'id'), COALESCE(max(id), 1)) FROM public.services;

-- Enable Row Level Security (RLS) & add policies
ALTER TABLE public.services ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.appointments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversation_state ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
    DROP POLICY IF EXISTS "Allow public read on services" ON public.services;
    CREATE POLICY "Allow public read on services" ON public.services FOR SELECT USING (true);

    DROP POLICY IF EXISTS "Allow public all on customers" ON public.customers;
    CREATE POLICY "Allow public all on customers" ON public.customers FOR ALL USING (true) WITH CHECK (true);

    DROP POLICY IF EXISTS "Allow public all on pets" ON public.pets;
    CREATE POLICY "Allow public all on pets" ON public.pets FOR ALL USING (true) WITH CHECK (true);

    DROP POLICY IF EXISTS "Allow public all on appointments" ON public.appointments;
    CREATE POLICY "Allow public all on appointments" ON public.appointments FOR ALL USING (true) WITH CHECK (true);

    DROP POLICY IF EXISTS "Allow public all on conversation_state" ON public.conversation_state;
    CREATE POLICY "Allow public all on conversation_state" ON public.conversation_state FOR ALL USING (true) WITH CHECK (true);
END
$$;
