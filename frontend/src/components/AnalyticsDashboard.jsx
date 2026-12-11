import React from 'react';
import {
  Activity,
  Award,
  Clock,
  Cpu,
  MonitorCheck,
  Target,
  TrendingUp,
  Users,
} from 'lucide-react';
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

function PredActualTooltip({ active, payload, label }) {
  if (!active || !payload || !payload.length) return null;
  const row = payload[0]?.payload;
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3 text-xs shadow-lg">
      <p className="font-bold text-slate-900">
        {label} • {row?.service_type}
      </p>
      <p className="mt-1 text-indigo-700">
        ML Predicted: <strong className="tabular-nums">{row?.predicted_wait} mins</strong>
      </p>
      <p className="text-emerald-700">
        Actual Wait: <strong className="tabular-nums">{row?.actual_wait} mins</strong>
      </p>
    </div>
  );
}

function HourlyTooltip({ active, payload, label }) {
  if (!active || !payload || !payload.length) return null;
  const row = payload[0]?.payload;
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3 text-xs shadow-lg">
      <p className="font-bold text-slate-900">{label} Hour Window</p>
      <p className="mt-1 text-rose-700">
        Avg Actual Wait: <strong className="tabular-nums">{row?.avg_wait} mins</strong>
      </p>
      <p className="text-indigo-700">
        Avg ML Predicted: <strong className="tabular-nums">{row?.avg_predicted} mins</strong>
      </p>
      <p className="text-slate-600">
        Clients Served: <strong className="tabular-nums">{row?.count}</strong>
      </p>
    </div>
  );
}

function CapacityTooltip({ active, payload, label }) {
  if (!active || !payload || !payload.length) return null;
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3 text-xs shadow-lg">
      <p className="font-bold text-slate-900">{label} People Ahead</p>
      <div className="mt-1 space-y-0.5">
        {payload.map((item) => (
          <p key={item.dataKey} style={{ color: item.color }}>
            {item.name}: <strong className="tabular-nums">{item.value} mins</strong>
          </p>
        ))}
      </div>
    </div>
  );
}

const SERVICE_COLORS = {
  General: '#4f46e5',
  Priority: '#f59e0b',
  Support: '#0ea5e9',
};

export default function AnalyticsDashboard({ analytics, loading }) {
  if (loading && !analytics) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center text-sm text-slate-500 shadow-sm">
        Loading graphs and ML performance analytics...
      </div>
    );
  }

  if (!analytics) {
    return (
      <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-700">
        Analytics data unavailable right now.
      </div>
    );
  }

  const {
    kpis,
    hourly_trends,
    predicted_vs_actual,
    capacity_curve,
    service_breakdown,
  } = analytics;

  return (
    <div className="space-y-6">
      {/* 4 KPI Cards */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Average Wait Time
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
              <Clock className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-3 text-3xl font-extrabold tabular-nums text-slate-900">
            {kpis.avg_wait_minutes}{' '}
            <span className="text-base font-semibold text-slate-500">mins</span>
          </p>
          <p className="mt-1 text-xs text-slate-500">Across today&apos;s served visits</p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Clients Served Today
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
              <Users className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-3 text-3xl font-extrabold tabular-nums text-slate-900">
            {kpis.total_served_today}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            <strong className="text-slate-700">{kpis.waiting_now}</strong> currently waiting
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              RandomForest Accuracy
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-50 text-amber-600">
              <Target className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-3 text-3xl font-extrabold tabular-nums text-slate-900">
            {kpis.model_r2_pct}%
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Live error (MAE): <strong className="text-emerald-700">±{kpis.prediction_mae} mins</strong>
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Active Counters
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-sky-50 text-sky-600">
              <MonitorCheck className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-3 text-3xl font-extrabold tabular-nums text-slate-900">
            {kpis.active_counters}{' '}
            <span className="text-base font-semibold text-slate-400">/ 5</span>
          </p>
          <p className="mt-1 text-xs text-slate-500">Open service desks right now</p>
        </div>
      </section>

      {/* Graphs Row 1: Predicted vs Actual & Hourly Rush Trends */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="mb-4 flex items-start justify-between gap-2">
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Predicted vs. Actual Wait Times
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                Compares ML estimates at check-in against real wait times for recent clients
              </p>
            </div>
            <TrendingUp className="h-5 w-5 shrink-0 text-indigo-500" />
          </div>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={predicted_vs_actual} margin={{ top: 10, right: 12, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="token_number" tick={{ fontSize: 11, fill: '#64748b' }} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: '#64748b' }} tickLine={false} unit="m" />
                <Tooltip content={<PredActualTooltip />} />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Line
                  type="monotone"
                  dataKey="predicted_wait"
                  name="ML Predicted (mins)"
                  stroke="#4f46e5"
                  strokeWidth={2.5}
                  strokeDasharray="5 4"
                  dot={{ r: 3.5, fill: '#4f46e5' }}
                />
                <Line
                  type="monotone"
                  dataKey="actual_wait"
                  name="Actual Wait (mins)"
                  stroke="#059669"
                  strokeWidth={2.5}
                  dot={{ r: 3.5, fill: '#059669' }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="mb-4 flex items-start justify-between gap-2">
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Hourly Rush &amp; Wait-Time Trend
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                Peak hours (10:00–11:00 &amp; 14:00) drive higher traffic and longer wait times
              </p>
            </div>
            <Activity className="h-5 w-5 shrink-0 text-rose-500" />
          </div>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={hourly_trends} margin={{ top: 10, right: 12, left: -16, bottom: 0 }}>
                <defs>
                  <linearGradient id="hourlyWaitGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#f43f5e" stopOpacity={0.25} />
                    <stop offset="95%" stopColor="#f43f5e" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748b' }} tickLine={false} />
                <YAxis yAxisId="left" tick={{ fontSize: 11, fill: '#64748b' }} tickLine={false} unit="m" />
                <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 11, fill: '#94a3b8' }} tickLine={false} />
                <Tooltip content={<HourlyTooltip />} />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar
                  yAxisId="right"
                  dataKey="count"
                  name="Clients Served"
                  fill="#c7d2fe"
                  radius={[6, 6, 0, 0]}
                  barSize={24}
                />
                <Area
                  yAxisId="left"
                  type="monotone"
                  dataKey="avg_wait"
                  name="Avg Actual Wait (mins)"
                  stroke="#e11d48"
                  strokeWidth={2.5}
                  fill="url(#hourlyWaitGrad)"
                />
                <Line
                  yAxisId="left"
                  type="monotone"
                  dataKey="avg_predicted"
                  name="Avg ML Predicted (mins)"
                  stroke="#4f46e5"
                  strokeWidth={2}
                  dot={false}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>
      </section>

      {/* Graphs Row 2: ML Counter Capacity Simulation & Service Breakdown */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm lg:col-span-7">
          <div className="mb-4 flex items-start justify-between gap-2">
            <div>
              <h3 className="text-base font-bold text-slate-900">
                ML What-If Simulation: Queue Depth vs. Open Counters
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                Live RandomForest forecasts showing how opening extra desks flattens wait times
              </p>
            </div>
            <Cpu className="h-5 w-5 shrink-0 text-indigo-500" />
          </div>

          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={capacity_curve} margin={{ top: 10, right: 12, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis
                  dataKey="people_ahead"
                  tick={{ fontSize: 11, fill: '#64748b' }}
                  tickLine={false}
                  tickFormatter={(v) => `${v} ahead`}
                />
                <YAxis tick={{ fontSize: 11, fill: '#64748b' }} tickLine={false} unit="m" />
                <Tooltip content={<CapacityTooltip />} />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Line type="monotone" dataKey="counters_1" name="1 Counter" stroke="#e11d48" strokeWidth={2.5} dot={{ r: 3 }} />
                <Line type="monotone" dataKey="counters_2" name="2 Counters" stroke="#f59e0b" strokeWidth={2.5} dot={{ r: 3 }} />
                <Line type="monotone" dataKey="counters_3" name="3 Counters" stroke="#4f46e5" strokeWidth={2.5} dot={{ r: 3 }} />
                <Line type="monotone" dataKey="counters_4" name="4 Counters" stroke="#059669" strokeWidth={2.5} dot={{ r: 3 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm lg:col-span-5">
          <div className="mb-4 flex items-start justify-between gap-2">
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Average Wait by Service Type
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                Priority tokens move fastest; Support takes longer per visit
              </p>
            </div>
            <Award className="h-5 w-5 shrink-0 text-amber-500" />
          </div>

          <div className="h-44 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={service_breakdown} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="service_type" tick={{ fontSize: 12, fill: '#475569' }} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: '#64748b' }} tickLine={false} unit="m" />
                <Tooltip />
                <Bar dataKey="avg_wait_minutes" name="Avg Wait (mins)" radius={[6, 6, 0, 0]} maxBarSize={48}>
                  {service_breakdown.map((entry) => (
                    <Cell
                      key={entry.service_type}
                      fill={SERVICE_COLORS[entry.service_type] || '#4f46e5'}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="mt-3 grid grid-cols-3 gap-2 border-t border-slate-100 pt-3 text-center text-xs">
            {service_breakdown.map((item) => (
              <div key={item.service_type} className="rounded-lg bg-slate-50 p-2">
                <p className="font-semibold text-slate-700">{item.service_type}</p>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  {item.count} served • {item.avg_wait_minutes}m
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}

