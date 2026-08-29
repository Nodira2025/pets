import React, { useState, useEffect } from 'react';
import { X, Calendar, Clock, User, Phone, Sparkles, RefreshCw } from 'lucide-react';
import { supabase } from '../lib/supabase';

export default function AgendaView({ onClose }) {
  const [selectedDate, setSelectedDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [appointments, setAppointments] = useState([]);
  const [loading, setLoading] = useState(false);

  const fetchAppointments = async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase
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
        .eq('appointment_date', selectedDate)
        .neq('status', 'cancelled')
        .order('start_time', { ascending: true });

      if (error) throw error;

      const formatted = (data || []).map(appt => ({
        id: appt.id,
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

      setAppointments(formatted);
    } catch (err) {
      console.error('Error loading appointments from Supabase:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAppointments();
  }, [selectedDate]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fadeIn">
      <div className="bg-white rounded-3xl w-full max-w-2xl shadow-2xl border border-pink-100 overflow-hidden flex flex-col max-h-[90vh]">
        
        {/* Header */}
        <div className="px-6 py-4 bg-gradient-to-r from-pink-600 to-pink-500 text-white flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Calendar className="w-5 h-5" />
            <h3 className="font-bold text-lg">Agenda de Turnos (Supabase)</h3>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-full hover:bg-white/20 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Date Filter Toolbar */}
        <div className="p-4 bg-pink-50/70 border-b border-pink-100 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold text-pink-900">Fecha:</span>
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="px-3 py-1.5 rounded-xl border border-pink-200 text-xs font-semibold bg-white focus:outline-none focus:ring-2 focus:ring-pink-300"
            />
          </div>

          <button
            onClick={fetchAppointments}
            disabled={loading}
            className="p-2 rounded-xl bg-white border border-pink-200 text-pink-700 hover:bg-pink-100 text-xs font-bold flex items-center gap-1.5 transition-all"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">Actualizar</span>
          </button>
        </div>

        {/* List of appointments */}
        <div className="p-6 overflow-y-auto flex-1 space-y-3">
          {loading ? (
            <div className="text-center py-12 text-pink-600 font-semibold text-sm">
              Cargando agenda...
            </div>
          ) : appointments.length === 0 ? (
            <div className="text-center py-12 text-gray-500">
              <span className="text-3xl block mb-2">🐾</span>
              <p className="font-semibold text-sm">No hay turnos registrados para esta fecha.</p>
              <p className="text-xs text-gray-600 mt-1">¡Los turnos agendados por la Web o WhatsApp aparecerán aquí!</p>
            </div>
          ) : (
            appointments.map((appt) => (
              <div
                key={appt.id}
                className="p-4 rounded-2xl border border-pink-100 bg-white hover:border-pink-300 shadow-sm transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="px-2.5 py-0.5 rounded-md bg-pink-100 text-pink-800 text-xs font-black">
                      {appt.start_time} - {appt.end_time} hs
                    </span>
                    <span className="text-xs font-bold text-gray-900">{appt.service_name}</span>
                    <span className={`text-[10px] uppercase font-bold px-2 py-0.5 rounded-full ${
                      appt.source === 'whatsapp' ? 'bg-emerald-100 text-emerald-800' : 'bg-blue-100 text-blue-800'
                    }`}>
                      {appt.source === 'whatsapp' ? 'WhatsApp Bot' : 'Web App'}
                    </span>
                  </div>

                  <div className="text-xs text-gray-600 flex flex-wrap items-center gap-x-4 gap-y-1 pt-1">
                    <span>🐶 <b>Mascota:</b> {appt.pet_name || 'Sin nombre'}</span>
                    <span>👤 <b>Dueño:</b> {appt.customer_name || 'Cliente'}</span>
                    <span>📱 <b>Tel:</b> {appt.phone}</span>
                  </div>

                  {appt.notes && (
                    <p className="text-[11px] text-gray-500 italic pt-0.5">
                      Nota: {appt.notes}
                    </p>
                  )}
                </div>

                <div className="shrink-0 flex sm:flex-col items-center sm:items-end justify-between sm:justify-center border-t sm:border-t-0 pt-2 sm:pt-0 border-pink-50">
                  <span className="text-xs font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-md">
                    Confirmado
                  </span>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Footer */}
        <div className="p-4 bg-gray-50 border-t border-gray-100 flex justify-end">
          <button
            onClick={onClose}
            className="px-5 py-2 rounded-xl bg-pink-600 text-white font-bold text-xs hover:bg-pink-700"
          >
            Cerrar
          </button>
        </div>

      </div>
    </div>
  );
}
