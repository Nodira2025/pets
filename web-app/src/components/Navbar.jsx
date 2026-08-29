import React from 'react';
import { Sparkles, Calendar, MessageCircle } from 'lucide-react';

export default function Navbar({ onOpenAgenda, onOpenWhatsAppDirect }) {
  return (
    <header className="sticky top-0 z-40 bg-white/90 backdrop-blur-md border-b border-pink-100 shadow-sm">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
        {/* Brand Logo */}
        <div className="flex items-center gap-2.5">
          <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-pink-500 to-pink-400 flex items-center justify-center text-white text-xl shadow-md shadow-pink-200">
            🐶
          </div>
          <div>
            <span className="font-extrabold text-lg sm:text-xl text-gray-900 tracking-tight flex items-center gap-1.5">
              PETS <span className="text-pink-600">SPA</span>
            </span>
            <span className="block text-[10px] font-semibold text-pink-500 uppercase tracking-wider -mt-1">
              Baño & Peluquería
            </span>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex items-center gap-2 sm:gap-3">
          <button
            onClick={onOpenAgenda}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-pink-200 text-pink-700 bg-pink-50 hover:bg-pink-100 text-xs sm:text-sm font-semibold transition-colors"
          >
            <Calendar className="w-4 h-4 text-pink-600" />
            <span className="hidden sm:inline">Ver</span> Agenda
          </button>
          
          <button
            onClick={onOpenWhatsAppDirect}
            className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-pink-600 hover:bg-pink-700 text-white text-xs sm:text-sm font-semibold shadow-sm shadow-pink-200 transition-all hover:scale-[1.02]"
          >
            <MessageCircle className="w-4 h-4 fill-white" />
            <span>Bot WhatsApp</span>
          </button>
        </div>
      </div>
    </header>
  );
}
