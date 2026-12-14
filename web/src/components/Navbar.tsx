import React, { useEffect, useState } from 'react';
import { TrainFront, Info, Settings } from 'lucide-react';
import { Language } from '../types';
import { NavTab, NAV_TABS } from './BottomNav';

interface NavbarProps {
  profileName: string;
  language?: Language;
  onToggleLanguage: () => void;
  onOpenProfile: () => void;
  onOpenMLModal: () => void;
  activeTab: NavTab;
  onChangeTab: (tab: NavTab) => void;
}

/** Compact header: brand, language switch, model info and settings (all 44px targets). */
export const Navbar: React.FC<NavbarProps> = ({ profileName, language = 'en', onToggleLanguage, onOpenProfile, onOpenMLModal, activeTab, onChangeTab }) => {
  const isTa = language === 'ta';
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 4);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  const btn = 'min-w-11 h-11 px-2.5 rounded-xl hover:bg-slate-100 text-slate-800 flex items-center justify-center gap-1.5 text-sm font-bold cursor-pointer';
  return (
    <header data-scrolled={scrolled} className="app-header sticky top-0 z-40 bg-white/95 backdrop-blur border-b border-slate-200 px-3 sm:px-6">
      <span className="scroll-progress" aria-hidden />
      <div className="max-w-2xl lg:max-w-6xl mx-auto h-14 flex items-center gap-2">
        <div className="flex items-center gap-2 flex-1 min-w-0">
          <span className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#0a7bd1] to-[#00508c] text-white flex items-center justify-center shrink-0 shadow-[0_6px_14px_-6px_rgba(0,102,178,.6)]" aria-hidden><TrainFront className="w-5 h-5" /></span>
          <span className="font-extrabold text-base text-slate-900 truncate">{isTa ? 'சென்னை மெட்ரோ' : 'Chennai Metro'}</span>
        </div>
        <nav aria-label={isTa ? 'முக்கிய பக்கங்கள்' : 'Main'} className="hidden lg:flex items-center gap-1 mr-4">
          {NAV_TABS(isTa).map(({ id, label, icon: Icon }) => {
            const active = activeTab === id;
            return (
              <button key={id} type="button" onClick={() => onChangeTab(id)} aria-current={active ? 'page' : undefined}
                className={`h-11 px-4 rounded-xl flex items-center gap-2 text-sm cursor-pointer ${active ? 'bg-blue-50 text-[#0066B2] font-extrabold' : 'text-slate-700 font-semibold hover:bg-slate-100'}`}>
                <Icon className="w-4 h-4" aria-hidden />{label}
              </button>
            );
          })}
        </nav>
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
