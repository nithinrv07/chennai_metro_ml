import React from 'react';
import { TrainFront, Info, Settings } from 'lucide-react';
import { Language } from '../types';

interface NavbarProps {
  profileName: string;
  language?: Language;
  onToggleLanguage: () => void;
  onOpenProfile: () => void;
  onOpenMLModal: () => void;
}

/** Compact header: brand, language switch, model info and settings (all 44px targets). */
export const Navbar: React.FC<NavbarProps> = ({ profileName, language = 'en', onToggleLanguage, onOpenProfile, onOpenMLModal }) => {
  const isTa = language === 'ta';
  const btn = 'min-w-11 h-11 px-2.5 rounded-xl hover:bg-slate-100 text-slate-800 flex items-center justify-center gap-1.5 text-sm font-bold cursor-pointer';
  return (
    <header className="sticky top-0 z-40 bg-white/95 backdrop-blur border-b border-slate-200 px-3 sm:px-6">
      <div className="max-w-2xl mx-auto h-14 flex items-center gap-2">
        <div className="flex items-center gap-2 flex-1 min-w-0">
          <span className="w-9 h-9 rounded-xl bg-[#0066B2] text-white flex items-center justify-center shrink-0" aria-hidden><TrainFront className="w-5 h-5" /></span>
          <span className="font-extrabold text-base text-slate-900 truncate">{isTa ? 'சென்னை மெட்ரோ' : 'Chennai Metro'}</span>
        </div>
        <button type="button" onClick={onToggleLanguage} className={btn} lang={isTa ? 'en' : 'ta'}
          aria-label={isTa ? 'English: switch language' : 'தமிழ்: switch to Tamil'}>
          {isTa ? 'English' : 'தமிழ்'}
        </button>
        <button type="button" onClick={onOpenMLModal} className={btn} aria-label={isTa ? 'நெரிசல் மாதிரி பற்றி' : 'About the crowd model'}>
          <Info className="w-5 h-5" aria-hidden />
        </button>
        <button type="button" onClick={onOpenProfile} className={btn} aria-label={isTa ? `அமைப்புகள் (${profileName})` : `Settings (${profileName})`}>
          <Settings className="w-5 h-5" aria-hidden />
        </button>
      </div>
    </header>
  );
};
