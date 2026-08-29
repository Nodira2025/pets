import React from 'react';
import { Clock, Check, Sparkles, Scissors, Bath, HeartPulse, Heart } from 'lucide-react';

const serviceIcons = {
  1: Bath,
  2: Scissors,
  3: HeartPulse,
  4: Sparkles
};

export default function ServiceList({ services, onSelectService }) {
  return (
    <section className="py-8 sm:py-12 max-w-5xl mx-auto px-4 sm:px-6">
      <div className="text-center max-w-2xl mx-auto mb-10">
        <h2 className="text-2xl sm:text-3xl font-extrabold text-gray-900 tracking-tight">
          Nuestros Servicios & Tratamientos 🛁
        </h2>
        <p className="mt-2 text-sm sm:text-base text-gray-600">
          Seleccioná el plan ideal según las necesidades y el tamaño de tu perro.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5 sm:gap-6">
        {services.map((service) => {
          const Icon = serviceIcons[service.id] || Sparkles;
          const isFeatured = service.id === 2;

          return (
            <div
              key={service.id}
              className={`relative bg-white rounded-3xl p-6 sm:p-7 border transition-all duration-200 card-hover flex flex-col justify-between ${
                isFeatured
                  ? 'border-pink-400 shadow-lg shadow-pink-100 ring-2 ring-pink-400/20'
                  : 'border-pink-100 shadow-sm'
              }`}
            >
              {isFeatured && (
                <div className="absolute -top-3 right-6 bg-gradient-to-r from-pink-600 to-rose-500 text-white text-[11px] font-extrabold px-3 py-1 rounded-full uppercase tracking-wider shadow-sm">
                  ★ Más Elegido
                </div>
              )}

              <div>
                {/* Header */}
                <div className="flex items-start justify-between gap-4 mb-4">
                  <div className="w-12 h-12 rounded-2xl bg-pink-50 border border-pink-100 flex items-center justify-center text-pink-600">
                    <Icon className="w-6 h-6" />
                  </div>
                  <div className="text-right">
                    <span className="text-2xl sm:text-3xl font-black text-gray-900">
                      ${service.price.toLocaleString('es-AR')}
                    </span>
                    <span className="block text-[11px] font-semibold text-gray-600">
                      precio final
                    </span>
                  </div>
                </div>

                <h3 className="text-lg sm:text-xl font-bold text-gray-900">
                  {service.name}
                </h3>
                <p className="mt-2 text-xs sm:text-sm text-gray-600 leading-relaxed">
                  {service.description}
                </p>

                {/* Duration Tag */}
                <div className="mt-4 flex items-center gap-1.5 text-xs font-semibold text-pink-700 bg-pink-50/80 px-2.5 py-1 rounded-lg w-fit">
                  <Clock className="w-3.5 h-3.5" />
                  <span>Duración estimada: {service.duration_minutes} min</span>
                </div>
              </div>

              {/* Action Button */}
              <div className="mt-6 pt-5 border-t border-pink-50 flex items-center gap-3">
                <button
                  onClick={() => onSelectService(service)}
                  className={`w-full py-3 px-4 rounded-xl font-bold text-sm transition-all flex items-center justify-center gap-2 ${
                    isFeatured
                      ? 'bg-pink-600 hover:bg-pink-700 text-white shadow-md shadow-pink-200'
                      : 'bg-pink-50 hover:bg-pink-100 text-pink-700 border border-pink-200'
                  }`}
                >
                  <Check className="w-4 h-4" />
                  <span>Reservar este Turno</span>
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
