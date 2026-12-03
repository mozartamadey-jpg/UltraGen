import {
  Database,
  DownloadCloud,
  FileOutput,
  Filter,
  Layers,
  ShieldCheck,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import type { CompactStats } from '../types/leadgen';

export type NavSection = 'leads' | 'collectors' | 'audits' | 'export' | 'tester' | 'config' | 'architecture';

interface SidebarProps {
  activeSection: NavSection;
  onSelectSection: (section: NavSection) => void;
  pilot: { city: string; niche: string } | null;
  stats: CompactStats | null;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const NAV_ITEMS: Array<{
  id: NavSection;
  label: string;
  icon: typeof Database;
}> = [
  { id: 'leads', label: 'База и кэш', icon: Database },
  { id: 'collectors', label: 'Коллекторы', icon: DownloadCloud },
  { id: 'audits', label: 'Аудит сайтов', icon: ShieldCheck },
  { id: 'export', label: 'Скоринг и экспорт', icon: FileOutput },
  { id: 'tester', label: 'Проверка и ввод', icon: Filter },
  { id: 'config', label: 'Конфигурация', icon: SlidersHorizontal },
  { id: 'architecture', label: 'Каркас и CLI', icon: Layers },
];

export function Sidebar({
  activeSection,
  onSelectSection,
  pilot,
  stats,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const navContent = (
    <div className="flex h-full flex-col justify-between bg-slate-100/80 border-r border-slate-200 px-4 py-5">
      <div>
        <div className="flex items-center justify-between px-2 pb-6">
          <span
            className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            LeadGen
          </span>
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Закрыть навигацию"
            className="lg:hidden p-1.5 text-slate-500 hover:text-slate-900 rounded-md focus-visible:outline-2 focus-visible:outline-blue-600"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav aria-label="Основная навигация" className="space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelectSection(item.id);
                  onCloseMobile();
                }}
                aria-current={active ? 'page' : undefined}
                className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-blue-600 ${
                  active
                    ? 'bg-white text-blue-700 border border-slate-200/90'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/50 border border-transparent'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      <div className="border-t border-slate-200 pt-4 px-2 space-y-2 text-xs text-slate-500">
        <div className="font-medium text-slate-700">Пилот · Этапы 1–4</div>
        <div>
          {pilot ? `${pilot.city} · ${pilot.niche}` : 'Екатеринбург · Кухни на заказ'}
        </div>
        <div className="font-mono tabular-nums text-slate-600">
          {stats ? `${stats.total} записей · ${stats.cached_keys} ключей кэша` : 'Загрузка БД...'}
        </div>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block w-60 shrink-0 h-screen sticky top-0">{navContent}</aside>
      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/30"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-50 w-64 max-w-[82vw] h-full bg-slate-50">
            {navContent}
          </aside>
        </div>
      )}
    </>
  );
}
