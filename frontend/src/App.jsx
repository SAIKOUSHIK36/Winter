import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowRight,
  BarChart3,
  Bell,
  BellOff,
  CheckCircle2,
  Clock,
  Crown,
  Download,
  Minus,
  Plus,
  Search,
  Sparkles,
  Ticket,
  UserCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import AnalyticsDashboard from './components/AnalyticsDashboard';
import MiniCounterChart from './components/MiniCounterChart';

const DEFAULT_HOST =
  typeof window !== 'undefined' ? window.location.hostname || '127.0.0.1' : '127.0.0.1';
const API_BASE = import.meta.env.VITE_API_BASE_URL || `http://${DEFAULT_HOST}:8000`;
const ACTIVE_TOKEN_KEY = 'smart_queue_active_token_number';

const SERVICE_INFO = {
  General: {
    label: 'General',
    subtitle: 'Standard inquiries & check-ins',
    badge: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  },
  Priority: {
    label: 'Priority',
    subtitle: 'Fast-lane & urgent assistance',
    badge: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  Support: {
    label: 'Support',
    subtitle: 'Technical help & troubleshooting',
    badge: 'bg-sky-50 text-sky-700 border-sky-200',
  },
};

const CONGESTION_BADGE = {
  Low: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Moderate: 'bg-amber-50 text-amber-800 border-amber-200',
  High: 'bg-rose-50 text-rose-700 border-rose-200',
};

function formatElapsedClock(isoString) {
  if (!isoString) return '00:00';
  const parsed = Date.parse(isoString);
  if (Number.isNaN(parsed)) return '00:00';
  const totalSecs = Math.max(0, Math.floor((Date.now() - parsed) / 1000));
  const mins = Math.floor(totalSecs / 60);
  const secs = totalSecs % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function playTurnChime() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    [523.25, 659.25, 783.99].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.08, ctx.currentTime + i * 0.12);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + i * 0.12 + 0.25);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime + i * 0.12);
      osc.stop(ctx.currentTime + i * 0.12 + 0.26);
    });
  } catch {
    // ignore browser audio restrictions
  }
}

async function apiRequest(path, options = {}) {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options,
  });
  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    try {
      const body = await res.json();
      if (body?.detail) msg = String(body.detail);
    } catch {
      // ignore parse errors
    }
    throw new Error(msg);
  }
  return res.json();
}

export default function App() {
  const [view, setView] = useState('client'); // 'client' | 'staff' | 'analytics'
  const [queue, setQueue] = useState(null);
  const [analytics, setAnalytics] = useState(null);
  const [analyticsLoading, setAnalyticsLoading] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');

  // Client join form
  const [clientName, setClientName] = useState('');
  const [serviceType, setServiceType] = useState('General');
  const [joining, setJoining] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);

  // Tracked digital ticket
  const [myTokenNumber, setMyTokenNumber] = useState(() => {
    try {
      return localStorage.getItem(ACTIVE_TOKEN_KEY) || '';
    } catch {
      return '';
    }
  });
  const [lastKnownMyToken, setLastKnownMyToken] = useState(null);
  const [prevStatus, setPrevStatus] = useState('');
  const [nowTick, setNowTick] = useState(Date.now());

  // Staff controls
  const [staffBusy, setStaffBusy] = useState(false);
  const [staffSearch, setStaffSearch] = useState('');
  const [staffFilter, setStaffFilter] = useState('All');

  const showToast = useCallback((msg) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(''), 3500);
    return () => clearTimeout(t);
  }, [toast]);

  const fetchQueueAndAnalytics = useCallback(async () => {
    try {
      const [queueData, analyticsData] = await Promise.all([
        apiRequest('/api/queue'),
        apiRequest('/api/analytics'),
      ]);
      setQueue(queueData);
      setAnalytics(analyticsData);
      setError('');
    } catch (err) {
      setError(err.message || 'Cannot reach backend server on port 8000.');
    } finally {
      setLoading(false);
      setAnalyticsLoading(false);
    }
  }, []);

  useEffect(() => {
    setAnalyticsLoading(true);
    fetchQueueAndAnalytics();
    const interval = setInterval(fetchQueueAndAnalytics, 3000);
    return () => clearInterval(interval);
  }, [fetchQueueAndAnalytics]);

  // 1-second timer for live waiting clock on ticket
  useEffect(() => {
    const timer = setInterval(() => setNowTick(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    try {
      if (myTokenNumber) {
        localStorage.setItem(ACTIVE_TOKEN_KEY, myTokenNumber);
      } else {
        localStorage.removeItem(ACTIVE_TOKEN_KEY);
      }
    } catch {
      // ignore storage errors
    }
  }, [myTokenNumber]);

  const activeTicket = useMemo(() => {
    if (!myTokenNumber || !queue) return null;
    if (queue.now_serving?.token_number === myTokenNumber) {
      return queue.now_serving;
    }
    const foundWaiting = queue.waiting_tokens?.find(
      (t) => t.token_number === myTokenNumber
    );
    if (foundWaiting) return foundWaiting;
    if (lastKnownMyToken?.token_number === myTokenNumber) {
      return { ...lastKnownMyToken, status: 'served', people_ahead: 0 };
    }
    return null;
  }, [myTokenNumber, queue, lastKnownMyToken]);

  // Trigger audio chime when user's tracked ticket transitions to 'serving'
  useEffect(() => {
    if (!activeTicket) {
      setPrevStatus('');
      return;
    }
    if (prevStatus === 'waiting' && activeTicket.status === 'serving') {
      if (soundEnabled) playTurnChime();
      showToast(`Token ${activeTicket.token_number} is now being served!`);
    }
    setPrevStatus(activeTicket.status);
  }, [activeTicket, prevStatus, soundEnabled, showToast]);

  const handleJoinQueue = async (e) => {
    e.preventDefault();
    if (joining) return;
    setJoining(true);
    setError('');
    try {
      const data = await apiRequest('/api/queue/join', {
        method: 'POST',
        body: JSON.stringify({
          client_name: clientName.trim() || 'Guest',
          service_type: serviceType,
        }),
      });
      setQueue(data.queue);
      setMyTokenNumber(data.token.token_number);
      setLastKnownMyToken(data.token);
      setPrevStatus('waiting');
      setClientName('');
      showToast(`Token ${data.token.token_number} issued (~${data.token.predicted_wait_minutes} mins wait)`);
      fetchQueueAndAnalytics();
    } catch (err) {
      setError(err.message || 'Failed to join queue.');
    } finally {
      setJoining(false);
    }
  };

  const handleCallNext = async () => {
    if (staffBusy) return;
    setStaffBusy(true);
    setError('');
    try {
      const data = await apiRequest('/api/queue/next', { method: 'POST' });
      setQueue(data.queue);
      const nextMsg = data.now_serving
        ? `Now serving ${data.now_serving.token_number} (${data.now_serving.client_name})`
        : 'Queue cleared!';
      showToast(nextMsg);
      fetchQueueAndAnalytics();
    } catch (err) {
      setError(err.message || 'Failed to call next token.');
    } finally {
      setStaffBusy(false);
    }
  };

  const handleChangeCounters = async (nextCount) => {
    if (staffBusy || nextCount < 1 || nextCount > 5) return;
    setStaffBusy(true);
    setError('');
    try {
      const data = await apiRequest('/api/counters', {
        method: 'POST',
        body: JSON.stringify({ active_counters: nextCount }),
      });
      setQueue(data);
      showToast(`Updated to ${nextCount} active ${nextCount === 1 ? 'counter' : 'counters'}`);
      fetchQueueAndAnalytics();
    } catch (err) {
      setError(err.message || 'Failed to update active counters.');
    } finally {
      setStaffBusy(false);
    }
  };

  const handleAddDemoVisitor = async () => {
    if (staffBusy) return;
    setStaffBusy(true);
    const demoNames = ['Olivia', 'Marcus', 'Zoya', 'Daniel', 'Hannah'];
    const demoServices = ['General', 'Priority', 'Support'];
    const pickName = demoNames[Math.floor(Math.random() * demoNames.length)];
    const pickSvc = demoServices[Math.floor(Math.random() * demoServices.length)];
    try {
      const data = await apiRequest('/api/queue/join', {
        method: 'POST',
        body: JSON.stringify({ client_name: pickName, service_type: pickSvc }),
      });
      setQueue(data.queue);
      showToast(`Added demo visitor ${data.token.token_number} (${pickSvc})`);
      fetchQueueAndAnalytics();
    } catch (err) {
      setError(err.message || 'Could not add demo visitor.');
    } finally {
      setStaffBusy(false);
    }
  };

  const handleExportCsv = () => {
    const rows = [
      ['Token', 'Client Name', 'Service Type', 'Status', 'People Ahead', 'Predicted Wait (mins)'],
      ...(queue?.now_serving
        ? [[
            queue.now_serving.token_number,
            queue.now_serving.client_name,
            queue.now_serving.service_type,
            'serving',
            0,
            queue.now_serving.predicted_wait_minutes,
          ]]
        : []),
      ...(queue?.waiting_tokens || []).map((t) => [
        t.token_number,
        t.client_name,
        t.service_type,
        t.status,
        t.people_ahead,
        t.predicted_wait_minutes,
      ]),
    ];
    const csv = rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'smart-queue-snapshot.csv';
    link.click();
    URL.revokeObjectURL(url);
    showToast('Exported queue snapshot CSV');
  };

  const handleClearTicket = () => {
    setMyTokenNumber('');
    setLastKnownMyToken(null);
    setPrevStatus('');
  };

  const waitingTokens = queue?.waiting_tokens || [];
  const nowServing = queue?.now_serving;
  const activeCounters = queue?.active_counters ?? 2;
  const peopleInQueue = queue?.people_in_queue ?? 0;
  const previewWaits = queue?.preview_waits || { General: 5, Priority: 2, Support: 9 };
  const congestion = queue?.congestion_level || 'Low';

  const filteredStaffTokens = useMemo(() => {
    return waitingTokens.filter((tok) => {
      const matchesService = staffFilter === 'All' || tok.service_type === staffFilter;
      const q = staffSearch.trim().toLowerCase();
      const matchesQuery =
        !q ||
        tok.token_number.toLowerCase().includes(q) ||
        tok.client_name.toLowerCase().includes(q);
      return matchesService && matchesQuery;
    });
  }, [waitingTokens, staffFilter, staffSearch]);

  const progressPct = useMemo(() => {
    if (!activeTicket || activeTicket.status !== 'waiting') return 0;
    const total = Math.max(peopleInQueue, activeTicket.people_ahead + 1);
    if (activeTicket.people_ahead === 0) return 92;
    return Math.max(18, Math.round(((total - activeTicket.people_ahead) / (total + 1)) * 100));
  }, [activeTicket, peopleInQueue]);

  void nowTick;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Header Navigation */}
      <header className="sticky top-0 z-30 border-b border-slate-200/90 bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm shadow-indigo-200">
                <Clock className="h-5 w-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="text-lg font-bold tracking-tight text-slate-900">
                    Smart Queue AI
                  </h1>
                  <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" />
                    Live 3s Sync
                  </span>
                </div>
                <p className="text-xs text-slate-500">
                  Real-time queue tokens, ML wait-time forecasts &amp; visual analytics
                </p>
              </div>
            </div>
          </div>

          {/* 3-Tab Switcher */}
          <nav className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => setView('client')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition sm:text-sm ${
                view === 'client'
                  ? 'bg-white text-indigo-700 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Ticket className="h-4 w-4" />
              <span>Client View</span>
            </button>
            <button
              type="button"
              onClick={() => setView('staff')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition sm:text-sm ${
                view === 'staff'
                  ? 'bg-white text-indigo-700 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Users className="h-4 w-4" />
              <span>Staff Control</span>
            </button>
            <button
              type="button"
              onClick={() => setView('analytics')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition sm:text-sm ${
                view === 'analytics'
                  ? 'bg-white text-indigo-700 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <BarChart3 className="h-4 w-4" />
              <span>Analytics &amp; Graphs</span>
            </button>
          </nav>
        </div>
      </header>

      {/* Toast Notification */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 rounded-xl border border-indigo-200 bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white shadow-lg">
          {toast}
        </div>
      )}

      <main className="mx-auto max-w-6xl px-4 py-7 sm:px-6">
        {error && (
          <div className="mb-6 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">
            {error}
          </div>
        )}

        {loading && !queue ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center text-sm text-slate-500 shadow-sm">
            Loading live queue status &amp; ML predictions...
          </div>
        ) : view === 'client' ? (
          <div className="space-y-6">
            {/* Top Status Bar */}
            <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="rounded-2xl border border-emerald-200/80 bg-white p-5 shadow-sm">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Now Serving
                  </p>
                  <span className="inline-flex h-2.5 w-2.5 rounded-full bg-emerald-500" />
                </div>
                {nowServing ? (
                  <>
                    <p className="mt-2 font-mono text-3xl font-extrabold text-emerald-600">
                      Token #{nowServing.token_number}
                    </p>
                    <p className="mt-1 text-xs font-medium text-slate-500">
                      {nowServing.client_name} • {nowServing.service_type}
                    </p>
                  </>
                ) : (
                  <p className="mt-2 text-2xl font-bold text-slate-400">Ready</p>
                )}
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  People in Queue
                </p>
                <div className="mt-2 flex items-baseline justify-between">
                  <span className="text-3xl font-extrabold tabular-nums text-slate-900">
                    {peopleInQueue}
                  </span>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700">
                    <UserCheck className="h-3.5 w-3.5" />
                    {activeCounters} {activeCounters === 1 ? 'Counter' : 'Counters'} Active
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  Average new wait: ~{previewWaits.General} mins
                </p>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Queue Traffic Level
                </p>
                <div className="mt-2.5 flex items-center justify-between gap-2">
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm font-bold ${
                      CONGESTION_BADGE[congestion] || CONGESTION_BADGE.Low
                    }`}
                  >
                    <Activity className="h-4 w-4" />
                    {congestion} Traffic
                  </span>
                </div>
                <p className="mt-2 text-xs text-slate-500">
                  Priority lane currently ~{previewWaits.Priority} mins
                </p>
              </div>
            </section>

            {/* Join Queue Form + Active Digital Ticket */}
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              <section
                className={`rounded-2xl border border-slate-200 bg-white p-6 shadow-sm ${
                  activeTicket ? 'lg:col-span-6' : 'lg:col-span-7'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700">
                    <Sparkles className="h-3.5 w-3.5" />
                    Quick Check-In
                  </span>
                  <button
                    type="button"
                    onClick={() => setSoundEnabled((prev) => !prev)}
                    title="Toggle turn alert chime"
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
                  >
                    {soundEnabled ? (
                      <>
                        <Bell className="h-3.5 w-3.5 text-indigo-600" />
                        <span>Alert On</span>
                      </>
                    ) : (
                      <>
                        <BellOff className="h-3.5 w-3.5 text-slate-400" />
                        <span>Muted</span>
                      </>
                    )}
                  </button>
                </div>

                <h2 className="mt-3 text-xl font-bold text-slate-900">Join the Queue</h2>
                <p className="mt-1 text-sm text-slate-500">
                  Enter your name and pick a service type — our RandomForest ML model calculates your exact wait time.
                </p>

                <form onSubmit={handleJoinQueue} className="mt-5 space-y-4">
                  <div>
                    <label
                      htmlFor="client-name"
                      className="mb-1.5 block text-sm font-semibold text-slate-700"
                    >
                      Your Name <span className="font-normal text-slate-400">(optional)</span>
                    </label>
                    <input
                      id="client-name"
                      type="text"
                      maxLength={60}
                      value={clientName}
                      onChange={(e) => setClientName(e.target.value)}
                      placeholder="e.g. Sarah"
                      className="w-full rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/15"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="service-type"
                      className="mb-1.5 block text-sm font-semibold text-slate-700"
                    >
                      Service Type
                    </label>
                    <select
                      id="service-type"
                      value={serviceType}
                      onChange={(e) => setServiceType(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/15"
                    >
                      <option value="General">
                        General — Est. ~{previewWaits.General} mins
                      </option>
                      <option value="Priority">
                        Priority (Fast Lane) — Est. ~{previewWaits.Priority} mins
                      </option>
                      <option value="Support">
                        Support — Est. ~{previewWaits.Support} mins
                      </option>
                    </select>
                  </div>

                  {/* Live Pre-join ML Forecast Strip */}
                  <div className="flex items-center justify-between rounded-xl border border-indigo-100 bg-indigo-50/70 px-4 py-3 text-xs">
                    <div>
                      <p className="font-medium text-slate-600">
                        Live ML Forecast for <strong>{serviceType}</strong>
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {SERVICE_INFO[serviceType]?.subtitle}
                      </p>
                    </div>
                    <span className="text-lg font-extrabold tabular-nums text-indigo-700">
                      ~{previewWaits[serviceType] ?? previewWaits.General} mins
                    </span>
                  </div>

                  <button
                    type="submit"
                    disabled={joining}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 py-3 text-sm font-semibold text-white shadow-sm shadow-indigo-200 transition hover:bg-indigo-700 disabled:opacity-60"
                  >
                    <Ticket className="h-4 w-4" />
                    <span>{joining ? 'Generating Token...' : 'Join Queue & Get Token'}</span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </form>
              </section>

              {/* Right Column: Active Digital Ticket OR Mini Graph when no ticket active yet */}
              {activeTicket ? (
                <section className="lg:col-span-6">
                  {activeTicket.status === 'serving' ? (
                    <div className="flex h-full flex-col justify-between rounded-2xl border-2 border-emerald-500 bg-gradient-to-br from-emerald-50 via-white to-teal-50 p-6 shadow-sm">
                      <div>
                        <div className="flex items-center justify-between">
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600 px-3 py-1 text-xs font-bold uppercase tracking-wider text-white">
                            <span className="h-2 w-2 animate-ping rounded-full bg-white" />
                            Now Serving You
                          </span>
                          <button
                            type="button"
                            onClick={handleClearTicket}
                            className="text-xs font-medium text-emerald-700 hover:underline"
                          >
                            Dismiss
                          </button>
                        </div>

                        <div className="my-8 text-center">
                          <p className="text-xs font-semibold uppercase tracking-wider text-emerald-700">
                            Your Token Number
                          </p>
                          <p className="mt-1 font-mono text-5xl font-extrabold text-slate-900">
                            {activeTicket.token_number}
                          </p>
                          <p className="mt-2 text-sm font-medium text-emerald-800">
                            Please proceed to an active counter right now!
                          </p>
                        </div>
                      </div>

                      <p className="text-center text-xs text-emerald-700">
                        {activeTicket.client_name} • {activeTicket.service_type}
                      </p>
                    </div>
                  ) : activeTicket.status === 'served' ? (
                    <div className="flex h-full flex-col items-center justify-center rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm">
                      <CheckCircle2 className="h-12 w-12 text-emerald-500" />
                      <p className="mt-3 font-mono text-3xl font-extrabold text-slate-900">
                        {activeTicket.token_number}
                      </p>
                      <p className="mt-1 text-sm font-semibold text-slate-700">
                        Your visit is complete — thank you!
                      </p>
                      <button
                        type="button"
                        onClick={handleClearTicket}
                        className="mt-5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
                      >
                        Done / Take New Token
                      </button>
                    </div>
                  ) : (
                    <div className="flex h-full flex-col justify-between rounded-2xl border border-indigo-200/80 bg-gradient-to-br from-slate-900 via-slate-900 to-indigo-950 p-6 text-white shadow-md">
                      <div>
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-semibold uppercase tracking-wider text-indigo-300">
                            Your Active Digital Ticket
                          </span>
                          <button
                            type="button"
                            onClick={handleClearTicket}
                            className="text-xs text-slate-400 hover:text-white"
                          >
                            Clear
                          </button>
                        </div>

                        <div className="mt-4 flex flex-wrap items-baseline justify-between gap-2">
                          <div>
                            <p className="text-xs text-slate-400">Your Token Number</p>
                            <p className="mt-1 font-mono text-5xl font-extrabold tracking-tight text-white">
                              {activeTicket.token_number}
                            </p>
                          </div>
                          <span className="rounded-lg bg-white/10 px-3 py-1 text-xs font-semibold text-indigo-100 ring-1 ring-white/15">
                            {activeTicket.service_type}
                          </span>
                        </div>
                        <p className="mt-1 text-sm text-slate-300">
                          {activeTicket.client_name} • Waited {formatElapsedClock(activeTicket.created_at)}
                        </p>

                        <div className="mt-5 grid grid-cols-2 gap-3">
                          <div className="rounded-xl bg-white/10 p-4 ring-1 ring-white/10">
                            <p className="text-xs text-slate-300">People Ahead of You</p>
                            <p className="mt-1 text-3xl font-extrabold tabular-nums text-white">
                              {activeTicket.people_ahead}
                            </p>
                          </div>
                          <div className="rounded-xl bg-white/10 p-4 ring-1 ring-white/10">
                            <p className="text-xs text-slate-300">Estimated Wait Time</p>
                            <p className="mt-1 text-3xl font-extrabold tabular-nums text-emerald-400">
                              ~{activeTicket.predicted_wait_minutes} mins
                            </p>
                          </div>
                        </div>

                        {/* Queue Progress */}
                        <div className="mt-4">
                          <div className="mb-1 flex items-center justify-between text-[11px] text-indigo-200">
                            <span>
                              {activeTicket.people_ahead === 0
                                ? 'Up next!'
                                : `${activeTicket.people_ahead} ahead in queue`}
                            </span>
                            <span>Auto-refreshes every 3s</span>
                          </div>
                          <div className="h-2 w-full overflow-hidden rounded-full bg-white/15">
                            <div
                              className="h-full rounded-full bg-gradient-to-r from-indigo-400 to-emerald-400 transition-all duration-500"
                              style={{ width: `${progressPct}%` }}
                            />
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
                </section>
              ) : (
                /* Before joining: show helpful Mini Graph of Wait Time by Counters */
                <section className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 shadow-sm lg:col-span-5">
                  <div>
                    <div className="flex items-center justify-between">
                      <h3 className="text-base font-bold text-slate-900">
                        Wait Time by Open Counters
                      </h3>
                      <button
                        type="button"
                        onClick={() => setView('analytics')}
                        className="text-xs font-semibold text-indigo-600 hover:underline"
                      >
                        Full Graphs →
                      </button>
                    </div>
                    <p className="mt-1 text-xs text-slate-500">
                      How our ML model predicts wait time right now across 1–5 active counters
                    </p>
                  </div>

                  <div className="mt-4">
                    <MiniCounterChart
                      data={analytics?.counter_comparison || []}
                      height={190}
                    />
                  </div>

                  <p className="mt-2 text-[11px] text-slate-400">
                    Highlighted bar = currently open ({activeCounters}{' '}
                    {activeCounters === 1 ? 'counter' : 'counters'}).
                  </p>
                </section>
              )}
            </div>

            {/* Bottom Row on Client View: Live Waiting Lineup + Counter Graph (if ticket active) */}
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              <section
                className={`rounded-2xl border border-slate-200 bg-white p-6 shadow-sm ${
                  activeTicket ? 'lg:col-span-7' : 'lg:col-span-12'
                }`}
              >
                <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-base font-bold text-slate-900">
                      Live Waiting Line ({waitingTokens.length})
                    </h3>
                    <p className="text-xs text-slate-500">
                      Click any waiting ticket to track it live in your Digital Ticket card
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setView('analytics')}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                  >
                    <BarChart3 className="h-3.5 w-3.5 text-indigo-600" />
                    View All Graphs
                  </button>
                </div>

                {waitingTokens.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-slate-200 py-8 text-center text-sm text-slate-500">
                    No one waiting right now — zero queue!
                  </p>
                ) : (
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 md:grid-cols-3">
                    {waitingTokens.map((tok) => {
                      const selected = tok.token_number === myTokenNumber;
                      return (
                        <button
                          key={tok.id}
                          type="button"
                          onClick={() => {
                            setMyTokenNumber(tok.token_number);
                            setLastKnownMyToken(tok);
                          }}
                          className={`flex items-center justify-between rounded-xl border px-3.5 py-3 text-left transition ${
                            selected
                              ? 'border-indigo-600 bg-indigo-50/70 ring-2 ring-indigo-600/15'
                              : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'
                          }`}
                        >
                          <div>
                            <div className="flex items-center gap-1.5">
                              <span className="font-mono text-sm font-extrabold text-slate-900">
                                {tok.token_number}
                              </span>
                              {tok.service_type === 'Priority' && (
                                <Crown className="h-3.5 w-3.5 text-amber-500" />
                              )}
                            </div>
                            <p className="text-xs text-slate-500">
                              {tok.client_name} • {tok.service_type}
                            </p>
                          </div>
                          <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-bold tabular-nums text-indigo-700">
                            ~{tok.predicted_wait_minutes}m
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </section>

              {activeTicket && (
                <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm lg:col-span-5">
                  <div className="mb-2 flex items-center justify-between">
                    <h3 className="text-base font-bold text-slate-900">
                      Counter Capacity Graph
                    </h3>
                    <button
                      type="button"
                      onClick={() => setView('analytics')}
                      className="text-xs font-semibold text-indigo-600 hover:underline"
                    >
                      All Graphs →
                    </button>
                  </div>
                  <p className="mb-3 text-xs text-slate-500">
                    Predicted wait by active desks ({activeCounters} open now)
                  </p>
                  <MiniCounterChart
                    data={analytics?.counter_comparison || []}
                    height={160}
                  />
                </section>
              )}
            </div>
          </div>
        ) : view === 'staff' ? (
          /* Staff Control View */
          <div className="space-y-6">
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              {/* Adjust Active Counters + Live Mini Bar Graph */}
              <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm lg:col-span-7">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <h2 className="text-base font-bold text-slate-900">
                      Active Counters &amp; Capacity Impact
                    </h2>
                    <p className="mt-1 text-xs text-slate-500">
                      Adjust open desks (1–5) to see wait times recalculate instantly across the graph.
                    </p>
                  </div>

                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      disabled={staffBusy || activeCounters <= 1}
                      onClick={() => handleChangeCounters(activeCounters - 1)}
                      aria-label="Decrease active counters"
                      className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-300 bg-white text-slate-700 transition hover:bg-slate-50 disabled:opacity-40"
                    >
                      <Minus className="h-4 w-4" />
                    </button>
                    <span className="min-w-[2.5rem] text-center text-3xl font-extrabold tabular-nums text-indigo-700">
                      {activeCounters}
                    </span>
                    <button
                      type="button"
                      disabled={staffBusy || activeCounters >= 5}
                      onClick={() => handleChangeCounters(activeCounters + 1)}
                      aria-label="Increase active counters"
                      className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-300 bg-white text-slate-700 transition hover:bg-slate-50 disabled:opacity-40"
                    >
                      <Plus className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                <div className="mt-4">
                  <MiniCounterChart
                    data={analytics?.counter_comparison || []}
                    height={170}
                  />
                </div>
              </section>

              {/* Call Next Token + Quick Operations */}
              <section className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 shadow-sm lg:col-span-5">
                <div>
                  <h2 className="text-base font-bold text-slate-900">Serve Next Client</h2>
                  <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50/70 p-4">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">
                      Currently Serving
                    </p>
                    {nowServing ? (
                      <div className="mt-1 flex items-baseline justify-between">
                        <span className="font-mono text-2xl font-extrabold text-slate-900">
                          #{nowServing.token_number}
                        </span>
                        <span className="text-xs font-semibold text-emerald-800">
                          {nowServing.client_name} ({nowServing.service_type})
                        </span>
                      </div>
                    ) : (
                      <p className="mt-1 text-sm font-medium text-slate-500">
                        No client currently at desk
                      </p>
                    )}
                  </div>
                </div>

                <div className="mt-5 space-y-2.5">
                  <button
                    type="button"
                    disabled={staffBusy || (!nowServing && waitingTokens.length === 0)}
                    onClick={handleCallNext}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 py-3.5 text-base font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <Users className="h-5 w-5" />
                    <span>{staffBusy ? 'Updating Queue...' : 'Call Next Token'}</span>
                  </button>

                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      disabled={staffBusy}
                      onClick={handleAddDemoVisitor}
                      className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 disabled:opacity-50"
                    >
                      <UserPlus className="h-3.5 w-3.5 text-indigo-600" />
                      <span>Add Walk-in</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleExportCsv}
                      className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-100"
                    >
                      <Download className="h-3.5 w-3.5 text-emerald-600" />
                      <span>Export CSV</span>
                    </button>
                  </div>
                </div>
              </section>
            </div>

            {/* Filterable Waiting Tokens List */}
            <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-6 py-4">
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    Waiting Tokens ({filteredStaffTokens.length})
                  </h3>
                  <p className="text-xs text-slate-500">
                    Priority tokens automatically advance to the front of the queue
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      value={staffSearch}
                      onChange={(e) => setStaffSearch(e.target.value)}
                      placeholder="Search token or name..."
                      className="rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 text-xs text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none"
                    />
                  </div>
                  <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs">
                    {['All', 'General', 'Priority', 'Support'].map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setStaffFilter(cat)}
                        className={`rounded-md px-2.5 py-1 font-semibold transition ${
                          staffFilter === cat
                            ? 'bg-white text-indigo-700 shadow-sm'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {cat}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {filteredStaffTokens.length === 0 ? (
                <div className="p-8 text-center text-sm text-slate-500">
                  No matching waiting tokens.
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {filteredStaffTokens.map((tok) => (
                    <div
                      key={tok.id}
                      className="flex flex-wrap items-center justify-between gap-4 px-6 py-4 hover:bg-slate-50/60"
                    >
                      <div className="flex items-center gap-4">
                        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100 text-xs font-bold tabular-nums text-slate-700">
                          #{tok.people_ahead + 1}
                        </span>
                        <span className="font-mono text-lg font-extrabold text-slate-900">
                          {tok.token_number}
                        </span>
                        <div>
                          <div className="flex items-center gap-2">
                            <p className="text-sm font-semibold text-slate-800">
                              {tok.client_name}
                            </p>
                            <span
                              className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                                (SERVICE_INFO[tok.service_type] || SERVICE_INFO.General).badge
                              }`}
                            >
                              {tok.service_type}
                            </span>
                          </div>
                          <p className="text-xs text-slate-500">
                            {tok.people_ahead} ahead • Waiting {formatElapsedClock(tok.created_at)}
                          </p>
                        </div>
                      </div>

                      <span className="rounded-lg bg-indigo-50 px-3 py-1.5 text-sm font-bold tabular-nums text-indigo-700">
                        ~{tok.predicted_wait_minutes} mins
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        ) : (
          /* Analytics & Graphs View */
          <AnalyticsDashboard analytics={analytics} loading={analyticsLoading} />
        )}
      </main>
    </div>
  );
}
