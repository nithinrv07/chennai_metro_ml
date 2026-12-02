/**
 * Client for the Python crowd-model API (proxied by server.ts in development).
 * Crowd predictions themselves are read through crowdModel.ts.
 */

export interface MLHealthResponse {
  status: string;
  model_loaded: boolean;
  model_type: string;
  dataset?: string;
  trained_at?: string;
  accuracy_score: number;
  macro_f1_score: number;
  log_loss?: number;
  baseline_accuracy: number;
  baseline_macro_f1: number;
  peak_rule_accuracy?: number;
  peak_rule_macro_f1?: number;
  validation_strategy?: string;
  train_window?: string;
  test_window?: string;
  classes: string[];
  total_training_samples: number;
  total_testing_samples?: number;
  feedback_logs_recorded?: number;
  feedback_samples_used?: number;
  supported_stations_count: number;
  timestamp: string;
}

export interface MLPredictResponse {
  station_id: string;
  station_name: string;
  day_of_week: string;
  hour: number;
  minute: number;
  is_peak_hour: boolean;
  service_status: 'Open' | 'Closed';
  message?: string;
  crowd_level?: 'Low' | 'Moderate' | 'High';
  probabilities?: { Low: number; Moderate: number; High: number };
  confidence_pct?: number;
  expected_platform_load_pct?: number;
}

export interface MLFeedbackPayload {
  tripId?: string;
  trainId?: string;
  station_name: string;
  predictedProbability?: number;
  actualCrowd: 'Low' | 'Moderate' | 'High' | 'Very High';
  boardingSucceeded: boolean;
  userWaitMinutes?: number;
  seatSecured: boolean;
  comment?: string;
  /** Local Chennai date-time of the trip, e.g. 2026-12-02T09:30:00 */
  tripLocalTime?: string;
}

export interface MLFeedbackResponse {
  success: boolean;
  message?: string;
  feedback_id?: string;
  attributedStation?: string;
  feedbackStored?: number;
}

async function getJson<T>(url: string, init?: RequestInit, timeoutMs = 5000): Promise<T | null> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const res = await fetch(url, { ...init, signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

/** null when the API is not reachable (e.g. static deployment without the Python service). */
export async function fetchMLHealth(): Promise<MLHealthResponse | null> {
  const data = await getJson<MLHealthResponse>('/api/ml/health');
  return data && data.model_loaded ? data : null;
}

export async function fetchMLPredict(stationName: string, hour: number, minute: number,
  dayOfWeek: string): Promise<MLPredictResponse | null> {
  return getJson<MLPredictResponse>('/api/ml/predict', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ station_name: stationName, hour, minute, day_of_week: dayOfWeek }),
  });
}

/** Store a trip report. Returns null when the API is not available. */
export async function submitTripFeedback(payload: MLFeedbackPayload): Promise<MLFeedbackResponse | null> {
  return getJson<MLFeedbackResponse>('/api/ml/feedback', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export async function retrainModel(): Promise<{ success: boolean; model_metadata?: Record<string, unknown> } | null> {
  return getJson('/api/ml/retrain', { method: 'POST' }, 120000);
}
