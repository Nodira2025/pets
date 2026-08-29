import React, { useState } from 'react';
import { X, Calendar, Clock, User, Phone, CheckCircle2, MessageCircle, AlertCircle, Sparkles } from 'lucide-react';
import { supabase } from '../lib/supabase';

const TIME_SLOTS = [
  '09:00', '10:00', '11:00', '12:00',
  '14:00', '15:00', '16:00', '17:00', '18:00'
];

export default function BookingWizard({ services, selectedService, onClose, onBookingSuccess }) {
  const [currentStep, setCurrentStep] = useState(1);
  const [serviceId, setServiceId] = useState(selectedService ? selectedService.id : (services[0]?.id || 1));
  const [petName, setPetName] = useState('');
  const [petBreed, setPetBreed] = useState('');
  const [petSize, setPetSize] = useState('medium');
  const [customerName, setCustomerName] = useState('');
  const [phone, setPhone] = useState('');
  const [date, setDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [time, setTime] = useState('10:00');
  const [notes, setNotes] = useState('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [confirmedData, setConfirmedData] = useState(null);

  const activeService = services.find(s => Number(s.id) === Number(serviceId)) || services[0];

  const handleSubmitBooking = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      const cleanPhone = phone.replace(/[^0-9]/g, '');
      if (!cleanPhone || !serviceId || !date || !time) {
        throw new Error('Faltan campos obligatorios (teléfono, servicio, fecha u hora).');
      }

      // Calculate end time
      const [startHour, startMin] = time.split(':').map(Number);
      const startTotalMinutes = startHour * 60 + startMin;
      const endTotalMinutes = startTotalMinutes + (activeService?.duration_minutes || 60);
      const endHour = String(Math.floor(endTotalMinutes / 60)).padStart(2, '0');
      const endMin = String(endTotalMinutes % 60).padStart(2, '0');
      const endTime = `${endHour}:${endMin}`;

      // Check conflicts in Supabase
      const { data: existingAppts, error: conflictErr } = await supabase
        .from('appointments')
        .select('id, start_time, end_time')
        .eq('appointment_date', date)
        .neq('status', 'cancelled');

      if (conflictErr) throw conflictErr;

      const hasConflict = (existingAppts || []).some(appt => {
        return !(endTime <= appt.start_time || time >= appt.end_time);
      });

      if (hasConflict) {
        throw new Error('Ese horario ya se encuentra ocupado. Por favor seleccioná otro turno.');
      }

      // 1. Get or create Customer
      let customerId = null;
      const { data: existingCust } = await supabase
        .from('customers')
        .select('id')
        .eq('phone', cleanPhone)
        .maybeSingle();

      if (existingCust) {
        customerId = existingCust.id;
        if (customerName) {
          await supabase.from('customers').update({ full_name: customerName }).eq('id', customerId);
        }
      } else {
        const { data: newCust, error: custErr } = await supabase
          .from('customers')
          .insert({ phone: cleanPhone, full_name: customerName || 'Cliente' })
          .select('id')
          .single();

        if (custErr) throw custErr;
        customerId = newCust.id;
      }

      // 2. Get or create Pet
      let petId = null;
      if (petName) {
        const { data: existingPet } = await supabase
          .from('pets')
          .select('id')
          .eq('customer_id', customerId)
          .ilike('name', petName.trim())
          .maybeSingle();

        if (existingPet) {
          petId = existingPet.id;
        } else {
          const { data: newPet, error: petErr } = await supabase
            .from('pets')
            .insert({
              customer_id: customerId,
              name: petName.trim(),
              breed: petBreed || '',
              size: petSize || 'medium'
            })
            .select('id')
            .single();

          if (petErr) throw petErr;
          petId = newPet.id;
        }
      }

      // 3. Create Appointment
      const { data: newAppt, error: apptErr } = await supabase
        .from('appointments')
        .insert({
          customer_id: customerId,
          pet_id: petId,
          service_id: Number(serviceId),
          appointment_date: date,
          start_time: time,
          end_time: endTime,
          status: 'confirmed',
          source: 'web_app',
          notes: notes || ''
        })
        .select('id')
        .single();

      if (apptErr) throw apptErr;

      setConfirmedData({
        customer_name: customerName,
        pet_name: petName,
        service: activeService?.name,
        date,
        start_time: time,
        end_time: endTime,
        price: activeService?.price
      });

      setCurrentStep(4); // Success step
      if (onBookingSuccess) onBookingSuccess();
    } catch (err) {
      console.error('Booking error:', err);
      setError(err.message || 'No se pudo agendar el turno.');
    } finally {
      setLoading(false);
    }
  };

  const handleOpenWhatsAppConfirmation = () => {
    if (!confirmedData) return;
    const msg = `¡Hola! Acabo de agendar un turno online en Pets Spa 🐶💖\n\n` +
      `🐾 Mascota: ${confirmedData.pet_name || petName}\n` +
      `🛁 Servicio: ${confirmedData.service}\n` +
      `📅 Fecha: ${confirmedData.date}\n` +
      `⏰ Horario: ${confirmedData.start_time} hs\n` +
      `👤 Dueño: ${confirmedData.customer_name || customerName}`;
    
    const url = `https://wa.me/?text=${encodeURIComponent(msg)}`;
    window.open(url, '_blank');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fadeIn">
      <div className="bg-white rounded-3xl w-full max-w-lg shadow-2xl border border-pink-100 overflow-hidden flex flex-col max-h-[90vh]">
        
        {/* Header */}
        <div className="px-6 py-4 bg-gradient-to-r from-pink-600 to-pink-500 text-white flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Sparkles className="w-5 h-5" />
            <h3 className="font-bold text-lg">
              {currentStep === 4 ? '¡Turno Confirmado!' : 'Agendar Turno'}
            </h3>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-full hover:bg-white/20 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Wizard Stepper */}
        {currentStep < 4 && (
          <div className="px-6 pt-4 pb-2 border-b border-pink-50 flex items-center justify-between text-xs font-semibold text-gray-500">
            <span className={currentStep === 1 ? 'text-pink-600 font-bold' : ''}>1. Servicio</span>
            <span>›</span>
            <span className={currentStep === 2 ? 'text-pink-600 font-bold' : ''}>2. Mascota & Dueño</span>
            <span>›</span>
            <span className={currentStep === 3 ? 'text-pink-600 font-bold' : ''}>3. Fecha & Hora</span>
          </div>
        )}

        {/* Modal Body */}
        <div className="p-6 overflow-y-auto flex-1">
          {error && (
            <div className="mb-4 p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-xs sm:text-sm flex items-center gap-2.5">
              <AlertCircle className="w-5 h-5 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* STEP 1: Choose Service */}
          {currentStep === 1 && (
            <div className="space-y-4">
              <h4 className="font-bold text-gray-900 text-base">Elegí el servicio:</h4>
              <div className="space-y-2.5">
                {services.map((svc) => (
                  <label
                    key={svc.id}
                    onClick={() => setServiceId(svc.id)}
                    className={`flex items-center justify-between p-3.5 rounded-2xl border cursor-pointer transition-all ${
                      Number(serviceId) === svc.id
                        ? 'border-pink-500 bg-pink-50/70 shadow-sm ring-1 ring-pink-400'
                        : 'border-gray-200 hover:border-pink-200 bg-white'
                    }`}
                  >
                    <div>
                      <span className="font-bold text-sm text-gray-900 block">{svc.name}</span>
                      <span className="text-xs text-gray-500">{svc.duration_minutes} min • {svc.description}</span>
                    </div>
                    <span className="font-extrabold text-sm text-pink-600">
                      ${svc.price.toLocaleString('es-AR')}
                    </span>
                  </label>
                ))}
              </div>

              <button
                type="button"
                onClick={() => setCurrentStep(2)}
                className="mt-6 w-full py-3.5 rounded-2xl bg-pink-600 hover:bg-pink-700 text-white font-bold text-sm shadow-md shadow-pink-200 transition-all"
              >
                Continuar a Datos de Mascota →
              </button>
            </div>
          )}

          {/* STEP 2: Pet & Owner Details */}
          {currentStep === 2 && (
            <div className="space-y-4">
              <h4 className="font-bold text-gray-900 text-base">Datos de tu mascota y contacto:</h4>

              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">Nombre de la Mascota *</label>
                <input
                  type="text"
                  required
                  placeholder="Ej: Milo, Luna, Rocco"
                  value={petName}
                  onChange={(e) => setPetName(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 focus:border-pink-500 focus:ring-2 focus:ring-pink-200 outline-none text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Raza</label>
                  <input
                    type="text"
                    placeholder="Ej: Caniche, Golden"
                    value={petBreed}
                    onChange={(e) => setPetBreed(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 focus:border-pink-500 focus:ring-2 focus:ring-pink-200 outline-none text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Tamaño</label>
                  <select
                    value={petSize}
                    onChange={(e) => setPetSize(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 focus:border-pink-500 focus:ring-2 focus:ring-pink-200 outline-none text-sm bg-white"
                  >
                    <option value="small">Chico (&lt; 10kg)</option>
                    <option value="medium">Mediano (10-25kg)</option>
                    <option value="large">Grande (25-40kg)</option>
                    <option value="giant">Gigante (&gt; 40kg)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">Tu Nombre Completo *</label>
                <input
                  type="text"
                  required
                  placeholder="Ej: María González"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 focus:border-pink-500 focus:ring-2 focus:ring-pink-200 outline-none text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">Teléfono / WhatsApp *</label>
                <input
                  type="tel"
                  required
                  placeholder="Ej: 5491123456789"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 focus:border-pink-500 focus:ring-2 focus:ring-pink-200 outline-none text-sm"
                />
              </div>

              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setCurrentStep(1)}
                  className="w-1/3 py-3 rounded-2xl border border-gray-200 hover:bg-gray-50 text-gray-600 font-bold text-sm"
                >
                  ← Volver
                </button>
                <button
                  type="button"
                  disabled={!petName || !customerName || !phone}
                  onClick={() => setCurrentStep(3)}
                  className="w-2/3 py-3 rounded-2xl bg-pink-600 hover:bg-pink-700 disabled:opacity-50 text-white font-bold text-sm shadow-md shadow-pink-200 transition-all"
                >
                  Continuar a Fecha y Hora →
                </button>
              </div>
            </div>
          )}

          {/* STEP 3: Date & Time Picker */}
          {currentStep === 3 && (
            <form onSubmit={handleSubmitBooking} className="space-y-4">
              <h4 className="font-bold text-gray-900 text-base">Seleccioná fecha y horario:</h4>

              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">Fecha del Turno</label>
                <input
                  type="date"
                  min={new Date().toISOString().split('T')[0]}
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 focus:border-pink-500 focus:ring-2 focus:ring-pink-200 outline-none text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">Horarios Disponibles</label>
                <div className="grid grid-cols-3 gap-2">
                  {TIME_SLOTS.map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setTime(t)}
                      className={`py-2 rounded-xl text-xs font-bold border transition-all ${
                        time === t
                          ? 'bg-pink-600 text-white border-pink-600 shadow-sm shadow-pink-200'
                          : 'bg-white text-gray-700 border-gray-200 hover:border-pink-300'
                      }`}
                    >
                      {t} hs
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">Observaciones o cuidados especiales</label>
                <textarea
                  rows="2"
                  placeholder="Ej: Es un poco nervioso, alérgico a perfumes fuertes..."
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl border border-gray-200 focus:border-pink-500 focus:ring-2 focus:ring-pink-200 outline-none text-xs"
                />
              </div>

              {/* Summary Card */}
              <div className="p-3.5 rounded-2xl bg-pink-50/60 border border-pink-100 text-xs text-gray-700 space-y-1">
                <div className="flex justify-between">
                  <span>Servicio:</span>
                  <span className="font-bold">{activeService?.name}</span>
                </div>
                <div className="flex justify-between">
                  <span>Mascota:</span>
                  <span className="font-bold">{petName}</span>
                </div>
                <div className="flex justify-between">
                  <span>Fecha & Hora:</span>
                  <span className="font-bold text-pink-700">{date} a las {time} hs</span>
                </div>
                <div className="flex justify-between text-sm pt-1 border-t border-pink-200 font-extrabold text-gray-900">
                  <span>Total:</span>
                  <span>${activeService?.price?.toLocaleString('es-AR')}</span>
                </div>
              </div>

              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setCurrentStep(2)}
                  className="w-1/3 py-3 rounded-2xl border border-gray-200 hover:bg-gray-50 text-gray-600 font-bold text-sm"
                >
                  ← Volver
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="w-2/3 py-3 rounded-2xl bg-pink-600 hover:bg-pink-700 disabled:opacity-50 text-white font-bold text-sm shadow-md shadow-pink-200 transition-all flex items-center justify-center gap-2"
                >
                  {loading ? 'Confirmando...' : 'Confirmar Turno 🎉'}
                </button>
              </div>
            </form>
          )}

          {/* STEP 4: Success Confirmation */}
          {currentStep === 4 && (
            <div className="text-center py-4 space-y-4">
              <div className="w-16 h-16 rounded-full bg-pink-100 border-2 border-pink-300 text-pink-600 mx-auto flex items-center justify-center animate-bounce">
                <CheckCircle2 className="w-10 h-10" />
              </div>

              <h4 className="text-xl font-black text-gray-900">¡Turno Agendado con Éxito!</h4>
              <p className="text-xs sm:text-sm text-gray-600 max-w-xs mx-auto">
                Tu cita quedó registrada en nuestra agenda para <b>{confirmedData?.date}</b> a las <b>{confirmedData?.start_time} hs</b>.
              </p>

              <div className="bg-pink-50 p-4 rounded-2xl border border-pink-100 text-left text-xs space-y-1.5 text-gray-700">
                <p>🐶 <b>Mascota:</b> {confirmedData?.pet_name || petName}</p>
                <p>🛁 <b>Servicio:</b> {confirmedData?.service}</p>
                <p>⏰ <b>Horario:</b> {confirmedData?.start_time} a {confirmedData?.end_time} hs</p>
                <p>💵 <b>Precio:</b> ${confirmedData?.price?.toLocaleString('es-AR')}</p>
              </div>

              <div className="space-y-2 pt-2">
                <button
                  onClick={handleOpenWhatsAppConfirmation}
                  className="w-full py-3.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm shadow-md flex items-center justify-center gap-2"
                >
                  <MessageCircle className="w-4 h-4 fill-white" />
                  <span>Notificar al WhatsApp del Spa</span>
                </button>

                <button
                  onClick={onClose}
                  className="w-full py-3 rounded-2xl border border-pink-200 text-pink-700 font-bold text-xs hover:bg-pink-50"
                >
                  Cerrar
                </button>
              </div>
            </div>
          )}

        </div>
      </div>
    </div>
  );
}
