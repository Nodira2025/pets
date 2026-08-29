import React, { useState, useEffect } from 'react';
import Navbar from './components/Navbar';
import Hero from './components/Hero';
import ServiceList from './components/ServiceList';
import BookingWizard from './components/BookingWizard';
import AgendaView from './components/AgendaView';
import { MessageCircle, Heart, Phone, MapPin, Sparkles } from 'lucide-react';
import { supabase } from './lib/supabase';

const FALLBACK_SERVICES = [
  {
    id: 1,
    name: 'Baño y Secado Completo',
    description: 'Incluye baño con shampoo premium, secado profesional, cepillado y perfume.',
    duration_minutes: 60,
    price: 15000
  },
  {
    id: 2,
    name: 'Baño + Corte Higiénico / Estilismo',
    description: 'Baño completo + corte de raza o deslanado + corte higiénico.',
    duration_minutes: 90,
    price: 22000
  },
  {
    id: 3,
    name: 'Baño Medicado / Piel Sensible',
    description: 'Tratamiento hipoalergénico con productos dermatológicos específicos.',
    duration_minutes: 60,
    price: 18000
  },
  {
    id: 4,
    name: 'Corte de Uñas y Limpieza de Oídos',
    description: 'Servicio exprés de higiene y cuidado básico.',
    duration_minutes: 30,
    price: 8000
  }
];

export default function App() {
  const [services, setServices] = useState(FALLBACK_SERVICES);
  const [isBookingOpen, setIsBookingOpen] = useState(false);
  const [isAgendaOpen, setIsAgendaOpen] = useState(false);
  const [selectedService, setSelectedService] = useState(null);

  const fetchServices = async () => {
    try {
      const { data, error } = await supabase
        .from('services')
        .select('*')
        .eq('is_active', true)
        .order('id', { ascending: true });

      if (!error && data && data.length > 0) {
        setServices(data);
      }
    } catch (err) {
      console.log('Using default services state:', err);
    }
  };

  useEffect(() => {
    fetchServices();
  }, []);

  const handleStartBooking = (service = null) => {
    setSelectedService(service || services[0]);
    setIsBookingOpen(true);
  };

  const handleWhatsAppDirect = () => {
    const defaultMsg = '¡Hola! 🐶 Me gustaría consultar por un turno para el baño de mi perrito.';
    window.open(`https://wa.me/?text=${encodeURIComponent(defaultMsg)}`, '_blank');
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#FFF5F8]">
      {/* Navigation */}
      <Navbar
        onOpenAgenda={() => setIsAgendaOpen(true)}
        onOpenWhatsAppDirect={handleWhatsAppDirect}
      />

      {/* Main Content */}
      <main className="flex-1">
        {/* Hero Section */}
        <Hero
          onStartBooking={() => handleStartBooking(services[0])}
          onWhatsAppDirect={handleWhatsAppDirect}
        />

        {/* Services Grid */}
        <ServiceList
          services={services}
          onSelectService={(svc) => handleStartBooking(svc)}
        />

        {/* Banner Section: WhatsApp Bot Conversion */}
        <section className="max-w-5xl mx-auto px-4 sm:px-6 py-10">
          <div className="bg-gradient-to-r from-pink-600 via-pink-500 to-rose-500 rounded-3xl p-8 sm:p-12 text-white shadow-xl shadow-pink-200/50 flex flex-col md:flex-row items-center justify-between gap-8">
            <div className="max-w-md space-y-2 text-center md:text-left">
              <span className="text-xs font-bold uppercase tracking-wider bg-white/20 px-3 py-1 rounded-full">
                Atención Inmediata 24/7
              </span>
              <h3 className="text-2xl sm:text-3xl font-black">
                ¿Preferís agendar por WhatsApp? 💬
              </h3>
              <p className="text-pink-100 text-sm sm:text-base">
                Nuestro bot te responde al instante, te muestra horarios disponibles y guarda tu turno automáticamente en nuestra base de datos.
              </p>
            </div>

            <button
              onClick={handleWhatsAppDirect}
              className="px-8 py-4 bg-white hover:bg-pink-50 text-pink-700 font-extrabold rounded-2xl shadow-lg transition-all hover:scale-105 active:scale-95 flex items-center gap-2.5 text-base shrink-0"
            >
              <MessageCircle className="w-5 h-5 text-emerald-600 fill-emerald-600" />
              <span>Chatear con el Bot Ahora</span>
            </button>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="bg-white border-t border-pink-100 py-8 mt-12 text-center text-xs text-gray-500 space-y-3">
        <div className="flex items-center justify-center gap-2 font-bold text-gray-800 text-sm">
          <span>🐾 Pets Grooming & Spa</span>
          <span>•</span>
          <span className="text-pink-600">Rosa & Blanco</span>
        </div>
        <p>Sistema inteligente de reservas • Integrado con WhatsApp Bot, n8n y SQLite</p>
        <p className="text-[11px] text-gray-600">© 2026 Todos los derechos reservados.</p>
      </footer>

      {/* Booking Wizard Modal */}
      {isBookingOpen && (
        <BookingWizard
          services={services}
          selectedService={selectedService}
          onClose={() => setIsBookingOpen(false)}
          onBookingSuccess={() => {}}
        />
      )}

      {/* Agenda Viewer Modal */}
      {isAgendaOpen && (
        <AgendaView onClose={() => setIsAgendaOpen(false)} />
      )}
    </div>
  );
}
