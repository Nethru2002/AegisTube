import { ReactNode } from 'react';

interface StatCardProps {
  title: string;
  value: string | number;
  icon: ReactNode;
  accentClass?: string;
}

export function StatCard({
  title,
  value,
  icon,
  accentClass = 'text-sky-400'
}: StatCardProps) {
  return (
    <div className="rounded-xl border border-slate-800/80 bg-slate-900/70 p-3.5">
      <div className="flex items-center justify-between text-xs font-medium text-slate-400">
        <span>{title}</span>
        <span className={accentClass}>{icon}</span>
      </div>
      <div className="mt-1.5 text-xl font-bold tracking-tight text-slate-50">{value}</div>
    </div>
  );
}