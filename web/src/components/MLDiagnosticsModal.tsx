import React, { useMemo, useState } from 'react';
import { X, Cpu, RefreshCw, Database, Info } from 'lucide-react';
import { MLHealthResponse, retrainModel } from '../utils/mlApi';
import { RouteStop } from '../types';
import { ALL_METRO_STATIONS } from '../data/transitData';
import { DAY_NAMES, formatClock, isPeakTime } from '../utils/network';
import { forecast, getModelMetrics, getModelSource, getSnapshotTime } from '../utils/crowdModel';

interface MLDiagnosticsModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentStop: RouteStop;
  health: MLHealthResponse | null;
  onModelUpdated: () => Promise<void> | void;
}

const pct = (v: unknown) => (typeof v === 'number' ? `${(v * 100).toFixed(1)}%` : '—');

export const MLDiagnosticsModal: React.FC<MLDiagnosticsModalProps> = ({ isOpen, onClose, currentStop, health, onModelUpdated }) => {
  const [stationId, setStationId] = useState(currentStop.id);
  const [day, setDay] = useState(2);
  const [minute, setMinute] = useState(9 * 60 + 30);
  const [retraining, setRetraining] = useState(false);
  const [retrainMsg, setRetrainMsg] = useState('');

  const live = getModelSource() === 'live' && health;
  const m = getModelMetrics() ?? {};
  const metrics = {
    accuracy: live ? health.accuracy_score : (m.accuracy_score as number),
    f1: live ? health.macro_f1_score : (m.macro_f1_score as number),
    logLoss: live ? health.log_loss : (m.log_loss as number),
    peakAcc: live ? health.peak_rule_accuracy : (m.peak_rule_accuracy as number),
    peakF1: live ? health.peak_rule_macro_f1 : (m.peak_rule_macro_f1 as number),
    baseAcc: live ? health.baseline_accuracy : (m.baseline_accuracy as number),
    baseF1: live ? health.baseline_macro_f1 : (m.baseline_macro_f1 as number),
    train: live ? health.total_training_samples : (m.total_training_samples as number),
    test: live ? health.total_testing_samples : (m.total_testing_samples as number),
    trainWindow: live ? health.train_window : (m.train_window as string),
    testWindow: live ? health.test_window : (m.test_window as string),
    feedback: live ? health.feedback_samples_used ?? 0 : (m.feedback_samples_used as number) ?? 0,
  };

  const f = useMemo(() => forecast(stationId, day, minute), [stationId, day, minute]);
  if (!isOpen) return null;

  const handleRetrain = async () => {
    setRetraining(true);
    setRetrainMsg('');
    const res = await retrainModel();
    setRetraining(false);
    if (res?.success) {
      setRetrainMsg('Model retrained and reloaded.');
      await onModelUpdated();
    } else {
      setRetrainMsg('Retraining failed or the model service is not running.');
    }
  };

  const rows: [string, number | undefined, number | undefined][] = [
    ['Crowd model (Random Forest)', metrics.accuracy, metrics.f1],
    ['Peak-hour rule (High in peak, else Low)', metrics.peakAcc, metrics.peakF1],
    ['Always predict the most common class', metrics.baseAcc, metrics.baseF1],
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm overflow-y-auto" role="dialog" aria-modal="true" aria-label="About the crowd model">
      <div className="bg-white border border-slate-200 rounded-3xl w-full max-w-2xl shadow-2xl max-h-[92vh] overflow-y-auto">
        <div className="p-5 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-blue-50 text-[#0066B2]"><Cpu className="w-5 h-5" /></div>
            <div>
              <h2 className="text-lg font-extrabold text-slate-900">About the crowd model</h2>
              <p className="text-xs text-slate-600">
                {live ? 'Live model API' : `Offline copy bundled with the app${getSnapshotTime() ? ` (generated ${getSnapshotTime()!.slice(0, 10)})` : ''}`}
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="w-11 h-11 flex items-center justify-center rounded-xl hover:bg-slate-100 cursor-pointer"><X className="w-5 h-5" /></button>
        </div>

        <div className="p-5 space-y-6">
          <section className="space-y-2">
            <h3 className="text-sm font-extrabold text-slate-900">How well it predicts (held-out test days)</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead><tr className="text-left text-xs uppercase text-slate-600"><th className="py-1.5">Method</th><th className="py-1.5">Accuracy</th><th className="py-1.5">Macro F1</th></tr></thead>
                <tbody className="divide-y divide-slate-100">
                  {rows.map(([name, acc, f1], i) => (
                    <tr key={name} className={i === 0 ? 'font-bold text-slate-900' : 'text-slate-600'}>
                      <td className="py-2 pr-2">{name}</td><td className="py-2 font-mono">{pct(acc)}</td><td className="py-2 font-mono">{typeof f1 === "number" ? f1.toFixed(3) : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-xs text-slate-600">
              Trained on {metrics.train?.toLocaleString() ?? '—'} samples ({metrics.trainWindow}), tested on {metrics.test?.toLocaleString() ?? '—'} later samples ({metrics.testWindow}).
              Log loss {typeof metrics.logLoss === 'number' ? metrics.logLoss.toFixed(3) : '—'}. Commuter reports used: {metrics.feedback}.
              Macro F1 matters most here because most time slots are quiet.
            </p>
          </section>

          <section className="p-3 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex gap-2">
            <Info className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              The training data is <strong>synthetic</strong>: generated from station type (residential, business district, hub, leisure), time of day and day of week
              to mimic commuter patterns. CMRL does not publish per-station, per-slot ridership. Treat the crowd levels as informed estimates, not measurements.
              Train times and fares are real (official CMRL timetable rules and fare chart).
            </span>
          </section>

          <section className="space-y-3">
            <h3 className="text-sm font-extrabold text-slate-900">Try it</h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <select value={stationId} onChange={e => setStationId(e.target.value)} aria-label="Station"
                className="bg-slate-50 border border-slate-200 rounded-xl px-2 min-h-11 text-sm">
                {ALL_METRO_STATIONS.map(s => <option key={s.id} value={s.id}>{s.short}</option>)}
              </select>
              <select value={day} onChange={e => setDay(Number(e.target.value))} aria-label="Day"
                className="bg-slate-50 border border-slate-200 rounded-xl px-2 min-h-11 text-sm">
                {DAY_NAMES.map((d, i) => <option key={d} value={i}>{d}</option>)}
              </select>
              <input type="time" value={formatClock(minute)} min="05:00" max="22:59" step={300} aria-label="Time"
                onChange={e => { const [h, mm] = e.target.value.split(':').map(Number); if (!Number.isNaN(h)) setMinute(h * 60 + (mm || 0)); }}
                className="bg-slate-50 border border-slate-200 rounded-xl px-2 min-h-11 text-sm" />
            </div>
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
              <div className="text-sm font-extrabold text-slate-900">
                {f.level} <span className="text-slate-600 font-semibold">· ~{f.loadPct}% platform load{isPeakTime(day, minute) ? ' · peak service' : ''}</span>
              </div>
              {(['Low', 'Moderate', 'High'] as const).map(k => (
                <div key={k} className="flex items-center gap-2 text-xs">
                  <span className="w-16 text-slate-600">{k}</span>
                  <div className="flex-1 h-2 bg-white rounded-full overflow-hidden border border-slate-200">
                    <div className={`h-full ${k === 'Low' ? 'bg-emerald-500' : k === 'Moderate' ? 'bg-amber-500' : 'bg-rose-500'}`} style={{ width: `${f.probabilities[k] * 100}%` }} />
                  </div>
                  <span className="w-10 text-right font-mono">{Math.round(f.probabilities[k] * 100)}%</span>
                </div>
              ))}
              <p className="text-xs text-slate-600">Inputs: station, station type and size, time of day, day of week, weekend. The app never sends a "peak" flag; peak is derived from the time.</p>
            </div>
          </section>

          <section className="flex items-center justify-between gap-3 flex-wrap">
            <span className="text-xs text-slate-600 flex items-center gap-1"><Database className="w-3.5 h-3.5" />
              {live ? 'Retraining adds commuter trip reports to the training data.' : 'Retraining needs the Python model service (python ml_service.py).'}
            </span>
            <button type="button" onClick={handleRetrain} disabled={!live || retraining}
              className="min-h-11 px-4 rounded-xl bg-[#0066B2] text-white text-sm font-bold flex items-center gap-1.5 disabled:opacity-40 cursor-pointer">
              <RefreshCw className={`w-3.5 h-3.5 ${retraining ? 'animate-spin' : ''}`} />{retraining ? 'Retraining…' : 'Retrain model'}
            </button>
          </section>
          {retrainMsg && <p className="text-xs font-semibold text-slate-700">{retrainMsg}</p>}
        </div>
      </div>
    </div>
  );
};
