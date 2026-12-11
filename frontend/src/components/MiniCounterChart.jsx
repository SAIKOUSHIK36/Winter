import React from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

function CustomTooltip({ active, payload }) {
  if (!active || !payload || !payload.length) return null;
  const item = payload[0]?.payload;
  return (
    <div className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs shadow-lg">
      <p className="font-bold text-slate-900">{item.label}</p>
      <p className="mt-0.5 text-indigo-700">
        Est. Wait for New Arrival:{' '}
        <strong className="tabular-nums">~{item.estimated_wait} mins</strong>
      </p>
      {item.is_current && (
        <p className="mt-0.5 font-semibold text-emerald-700">Currently Active</p>
      )}
    </div>
  );
}

export default function MiniCounterChart({ data = [], height = 180 }) {
  if (!data.length) return null;

  return (
    <div style={{ height }} className="w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
          <XAxis
            dataKey="label"
            tick={{ fontSize: 11, fill: '#64748b' }}
            tickLine={false}
          />
          <YAxis
            tick={{ fontSize: 11, fill: '#64748b' }}
            tickLine={false}
            unit="m"
          />
          <Tooltip content={<CustomTooltip />} />
          <Bar dataKey="estimated_wait" radius={[6, 6, 0, 0]} maxBarSize={38}>
            {data.map((entry) => (
              <Cell
                key={entry.counters}
                fill={entry.is_current ? '#4f46e5' : '#cbd5e1'}
              />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

