import React from 'react';
import { Sparkles, MessageCircle, Calendar, Heart, ShieldCheck } from 'lucide-react';

export default function Hero({ onStartBooking, onWhatsAppDirect }) {
  return (
    <section className="relative overflow-hidden pt-8 pb-12 sm:pt-14 sm:pb-20">
      {/* Background Decorative Blobs */}
      <div className="absolute top-0 left-1/2 -translate-x-1/2 w-full max-w-7xl h-96 bg-gradient-to-b from-pink-200/40 via-pink-100/20 to-transparent -z-10 blur-3xl pointer-events-none" />

      <div className="max-w-5xl mx-auto px-4 sm:px-6 text-center">
        {/* Top pill badge */}
        <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white border border-pink-200 text-pink-700 text-xs sm:text-sm font-semibold shadow-sm mb-6 animate-pulse">
          <Sparkles className="w-4 h-4 text-pink-500" />
          <span>¡Mimos, baño con espuma y estilismo profesional!</span>
        </div>

        {/* Main Headline */}
        <h1 className="text-3xl sm:text-5xl md:text-6xl font-black text-gray-900 tracking-tight leading-[1.15] max-w-3xl mx-auto">
          El baño que tu perrito <span className="text-transparent bg-clip-text bg-gradient-to-r from-pink-600 via-pink-500 to-rose-500">ama y merece</span> 🐶✨
        </h1>

        <p className="mt-4 sm:mt-6 text-base sm:text-lg text-gray-600 max-w-xl mx-auto leading-relaxed">
          Elegí el servicio perfecto para tu mascota y reservá tu turno en 30 segundos, ya sea de forma directa o chateando con nuestro bot inteligente.
        </p>

        {/* Dual Conversion CTA buttons */}
        <div className="mt-8 flex flex-col sm:flex-row items-center justify-center gap-3.5 sm:gap-4 max-w-md mx-auto">
          <button
            onClick={onStartBooking}
            className="w-full sm:w-auto flex items-center justify-center gap-2.5 px-7 py-3.5 rounded-2xl bg-gradient-to-r from-pink-600 to-pink-500 hover:from-pink-700 hover:to-pink-600 text-white font-bold text-base shadow-lg shadow-pink-300/60 transition-all hover:scale-[1.02] active:scale-[0.98]"
          >
            <Calendar className="w-5 h-5" />
            <span>Agendar Turno Online</span>
          </button>

          <button
            onClick={onWhatsAppDirect}
            className="w-full sm:w-auto flex items-center justify-center gap-2.5 px-6 py-3.5 rounded-2xl bg-white hover:bg-pink-50/80 border-2 border-pink-300 text-pink-700 font-bold text-base shadow-sm transition-all hover:scale-[1.02] active:scale-[0.98]"
          >
            <MessageCircle className="w-5 h-5 text-emerald-500 fill-emerald-500" />
            <span>Pedir por WhatsApp</span>
          </button>
        </div>

        {/* Trust Badges */}
        <div className="mt-10 pt-8 border-t border-pink-100 flex flex-wrap items-center justify-center gap-6 sm:gap-10 text-xs sm:text-sm font-medium text-gray-600">
          <div className="flex items-center gap-1.5">
            <Heart className="w-4 h-4 text-pink-500 fill-pink-500" />
            <span>Cuidado 100% libre de estrés</span>
          </div>
          <div className="flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-pink-600" />
            <span>Shampoos hipoalergénicos</span>
          </div>
          <div className="flex items-center gap-1.5">
            <Sparkles className="w-4 h-4 text-pink-500" />
            <span>Secado y perfume premium</span>
          </div>
        </div>
      </div>
    </section>
  );
}
