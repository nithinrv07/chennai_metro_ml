import React from 'react';
import { Compass, Map, BarChart3 } from 'lucide-react';
import { Language } from '../types';

export type NavTab = 'plan' | 'map' | 'trends';

interface BottomNavProps {
  activeTab: NavTab;
  onChangeTab: (tab: NavTab) => void;
  language?: Language;
}

export const NAV_TABS = (isTa: boolean) => [
  { id: 'plan' as NavTab, label: isTa ? 'திட்டமிடு' : 'Plan', icon: Compass },
  { id: 'map' as NavTab, label: isTa ? 'வரைபடம்' : 'Map', icon: Map },
  { id: 'trends' as NavTab, label: isTa ? 'நெரிசல் போக்கு' : 'Crowd trends', icon: BarChart3 },
];

/** Phone and tablet tab bar; on wide screens the tabs live in the header instead. */
export const BottomNav: React.FC<BottomNavProps> = ({ activeTab, onChangeTab, language = 'en' }) => {
  const isTa = language === 'ta';
  const tabs = NAV_TABS(isTa);

  return (
    <nav aria-label={isTa ? 'முக்கிய பக்கங்கள்' : 'Main'} className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur border-t border-slate-200 px-2 pt-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))]">
      <div className="max-w-md mx-auto grid grid-cols-3 gap-1">
        {tabs.map(({ id, label, icon: Icon }) => {
          const active = activeTab === id;
          return (
            <button key={id} type="button" onClick={() => onChangeTab(id)} aria-current={active ? 'page' : undefined}
              className={`min-h-14 rounded-2xl flex flex-col items-center justify-center gap-0.5 text-xs cursor-pointer ${active ? 'text-[#0066B2] font-extrabold bg-blue-50' : 'text-slate-600 font-semibold hover:bg-slate-50'}`}>
              <Icon className="w-5 h-5" aria-hidden />
              {label}
            </button>
          );
        })}
      </div>
    </nav>
  );
};
