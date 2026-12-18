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
    <div className="flex flex-col justify-between rounded-xl border border-slate-800/80 bg-slate-900/70 p-3">
      <div className="flex items-center justify-between gap-1 text-[11px] font-medium text-slate-400">
        <span className="whitespace-nowrap">{title}</span>
        <span className={`shrink-0 ${accentClass}`}>{icon}</span>
      </div>
      <div className="mt-1.5 whitespace-nowrap text-base font-bold tracking-tight text-slate-50">
        {value}
      </div>
    </div>
  );
}