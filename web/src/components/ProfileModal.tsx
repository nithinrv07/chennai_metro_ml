import React, { useState } from 'react';
import { X, BarChart3, Trash2 } from 'lucide-react';
import { UserProfile } from '../types';

interface ProfileModalProps {
  profile: UserProfile;
  onClose: () => void;
  onUpdateProfile: (updated: UserProfile) => void;
  onOpenCrowdDNA: () => void;
}

/** Local settings. Nothing here leaves the device; there is no account or card integration. */
export const ProfileModal: React.FC<ProfileModalProps> = ({ profile, onClose, onUpdateProfile, onOpenCrowdDNA }) => {
  const [name, setName] = useState(profile.name);

  const save = () => {
    onUpdateProfile({ ...profile, name: name.trim() || 'Guest' });
    onClose();
  };

  const clearAll = () => {
    localStorage.removeItem('cmrl-ai:v2');
    window.location.reload();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="Settings">
      <div className="bg-white border border-slate-200 w-full max-w-md rounded-3xl p-6 shadow-2xl relative space-y-5 max-h-[90vh] overflow-y-auto">
        <button type="button" onClick={onClose} aria-label="Close" className="absolute top-3 right-3 w-11 h-11 flex items-center justify-center rounded-full bg-slate-100 hover:bg-slate-200 cursor-pointer">
          <X className="w-4 h-4" />
        </button>
        <h2 className="text-lg font-extrabold text-slate-900">Settings</h2>

        <label className="block">
          <span className="text-xs font-bold text-slate-700">Your name (shown in the header)</span>
          <input value={name} onChange={e => setName(e.target.value)} maxLength={40}
            className="mt-1 w-full bg-slate-50 border border-slate-200 rounded-xl px-3 min-h-11 text-sm focus:outline-none focus:border-blue-500" />
        </label>

        <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 text-xs text-slate-600">
          Crowd reports you have sent: <strong className="font-mono text-slate-900">{profile.contributionsCount}</strong>
          <p className="text-xs text-slate-600 mt-1">Reports are used the next time the crowd model is retrained. Your start station, destination and name are saved only in this browser.</p>
        </div>

        <button type="button" onClick={() => { onClose(); onOpenCrowdDNA(); }}
          className="w-full p-3 rounded-2xl bg-blue-50 border border-blue-100 hover:bg-blue-100 text-[#0066B2] text-xs font-bold flex items-center gap-2 cursor-pointer">
          <BarChart3 className="w-4 h-4" />Crowd trends for your station
        </button>

        <div className="flex gap-2">
          <button type="button" onClick={clearAll}
            className="px-4 py-3 rounded-2xl border border-slate-200 text-slate-600 hover:bg-slate-50 text-xs font-bold flex items-center gap-1.5 cursor-pointer">
            <Trash2 className="w-3.5 h-3.5" />Clear saved data
          </button>
          <button type="button" onClick={save} className="flex-1 py-3 rounded-2xl bg-slate-900 hover:bg-black text-white font-bold text-xs cursor-pointer">Save</button>
        </div>
      </div>
    </div>
  );
};
