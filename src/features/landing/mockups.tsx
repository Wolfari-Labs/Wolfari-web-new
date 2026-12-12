import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Bookmark,
  Coffee,
  FileSpreadsheet,
  FileText,
  Landmark,
  Plane,
  Sun,
  Waves,
} from 'lucide-react';
import { Bell, CloudSun, MapPin, Search } from '@/components/brand/icons';
import { Avatar } from '@/components/ui/avatar';
import { Photo } from './media';
import { cn } from '@/lib/utils';

/** Made-up members used by every mockup (no real people). */
export const SAMPLE_MEMBERS = [
  'Phạm Minh Anh',
  'Võ Gia Bảo',
  'Lý Đức Long',
  'Đặng Thu Hà',
  'Bùi Ngọc Lan',
] as const;

/** Illustrative app screens built from real UI pieces (sample data, not screenshots). */
export function PhoneFrame({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        'relative aspect-[9/18.5] w-[12rem] overflow-hidden rounded-[2.2rem] border-[7px] border-[#121a1d] bg-background shadow-pop sm:w-[13.25rem]',
        className,
      )}
    >
      <div className="absolute top-1.5 left-1/2 z-10 h-4 w-16 -translate-x-1/2 rounded-full bg-[#121a1d]" />
      <div className="flex h-full flex-col gap-2.5 overflow-hidden px-3 pt-8 pb-3 text-[0.7rem] leading-tight">
        {children}
      </div>
    </div>
  );
}

function Row({
  icon,
  title,
  meta,
  tone = 'primary',
}: {
  icon: ReactNode;
  title: string;
  meta?: string;
  tone?: string;
}) {
  return (
    <div className="flex items-center gap-2 rounded-xl bg-surface p-2 shadow-sm">
      <span
        className={cn(
          'inline-flex size-7 shrink-0 items-center justify-center rounded-lg [&_svg]:size-3.5',
          tone === 'primary' && 'bg-primary-soft text-primary-soft-foreground',
          tone === 'accent' && 'bg-accent-soft text-accent-soft-foreground',
          tone === 'sun' && 'bg-sun-soft text-sun-soft-foreground',
          tone === 'info' && 'bg-info-soft text-info',
        )}
      >
        {icon}
      </span>
      <span className="grid min-w-0 flex-1">
        <span className="truncate font-bold">{title}</span>
        {meta && <span className="truncate text-muted-foreground">{meta}</span>}
      </span>
    </div>
  );
}

export function DiscoverScreen() {
  const { t } = useTranslation();
  return (
    <PhoneFrame>
      <div className="flex items-center gap-1.5 rounded-full bg-surface px-3 py-2 shadow-sm">
        <Search className="size-3.5 text-muted-foreground" />
        <span className="font-semibold">{t('landing.destinations.items.hoian.name')}</span>
      </div>
      <div className="relative h-24 overflow-hidden rounded-2xl">
        <Photo name="hoian-street" sizes="200px" className="size-full" />
        <span className="absolute bottom-2 left-2 rounded-full bg-black/55 px-2 py-0.5 font-bold text-white">
          {t('landing.mock.guide')}
        </span>
      </div>
      <p className="font-bold text-muted-foreground uppercase">{t('landing.mock.nearby')}</p>
      <Row icon={<Coffee />} title={t('landing.mock.cafe')} meta="350 m" tone="sun" />
      <Row icon={<Landmark />} title={t('landing.mock.museum')} meta="1,2 km" tone="info" />
      <Row icon={<Bookmark />} title={t('landing.mock.saved')} meta="8" tone="accent" />
      <div className="mt-auto flex items-center gap-2 rounded-xl bg-primary-soft p-2 font-bold text-primary-soft-foreground">
        <CloudSun className="size-4" />
        {t('landing.mock.weather')}
      </div>
    </PhoneFrame>
  );
}

export function PlanScreen() {
  const { t } = useTranslation();
  return (
    <PhoneFrame>
      <p className="text-sm font-extrabold">{t('landing.mock.tripName')}</p>
      <div className="flex gap-1">
        {[1, 2, 3].map((n) => (
          <span
            key={n}
            className={cn(
              'rounded-full px-2.5 py-1 font-bold',
              n === 1 ? 'bg-primary text-primary-foreground' : 'bg-surface text-muted-foreground',
            )}
          >
            {t('landing.mock.dayLabel', { n })}
          </span>
        ))}
      </div>
      <div className="relative h-24 overflow-hidden rounded-2xl bg-[#e4eee9] dark:bg-[#1d2c2a]">
        <svg viewBox="0 0 200 96" className="absolute inset-0 size-full">
          <path d="M0 70 Q 50 60 80 75 T 200 60" stroke="#c9dcd2" strokeWidth="10" fill="none" />
          <path d="M20 20 L 180 85" stroke="#d9e6df" strokeWidth="6" />
          <path
            d="M30 72 C 60 30, 110 70, 160 24"
            stroke="var(--primary)"
            strokeWidth="3.5"
            strokeDasharray="1 7"
            strokeLinecap="round"
            fill="none"
          />
          {[
            [30, 72],
            [95, 52],
            [160, 24],
          ].map(([x, y], index) => (
            <circle
              key={index}
              cx={x}
              cy={y}
              r="5.5"
              fill="var(--primary)"
              stroke="#fff"
              strokeWidth="2.5"
            />
          ))}
        </svg>
        <span className="absolute right-2 bottom-2 rounded-full bg-surface px-2 py-0.5 font-bold">
          {t('landing.mock.route')}
        </span>
      </div>
      {[
        ['06:30', <Plane key="p" />, t('landing.mock.flight'), 'info'],
        ['09:00', <Coffee key="c" />, t('landing.mock.breakfast'), 'sun'],
        ['16:30', <Waves key="w" />, t('landing.mock.beach'), 'primary'],
        ['19:00', <Sun key="s" />, t('landing.mock.lanterns'), 'accent'],
      ].map(([time, icon, title, tone]) => (
        <div key={time as string} className="flex items-center gap-2">
          <span className="w-9 shrink-0 font-bold text-muted-foreground">{time as string}</span>
          <div className="flex-1">
            <Row icon={icon as ReactNode} title={title as string} tone={tone as string} />
          </div>
        </div>
      ))}
    </PhoneFrame>
  );
}

export function CrewScreen() {
  const { t } = useTranslation();
  const people = SAMPLE_MEMBERS;
  return (
    <PhoneFrame>
      <p className="text-sm font-extrabold">{t('landing.mock.tripName')}</p>
      <div className="flex items-center justify-between rounded-xl bg-surface p-2 shadow-sm">
        <div className="flex -space-x-2">
          {people.map((name) => (
            <Avatar key={name} name={name} size="sm" className="size-7 text-[0.6rem]" />
          ))}
        </div>
        <span className="font-bold text-muted-foreground">{t('landing.mock.members')}</span>
      </div>
      <div className="rounded-xl border border-dashed border-primary/50 bg-primary-soft p-2 text-center">
        <p className="text-muted-foreground">{t('landing.mock.inviteCode')}</p>
        <p className="text-base font-black tracking-[0.2em] text-primary-soft-foreground">
          WOLF-8K2Q
        </p>
      </div>
      <div className="grid gap-2 rounded-2xl bg-surface p-2.5 shadow-sm">
        <p className="font-extrabold">{t('landing.mock.fund')}</p>
        <div className="h-2.5 overflow-hidden rounded-full bg-surface-sunken">
          <div className="h-full w-[62%] rounded-full bg-primary" />
        </div>
        <div className="flex justify-between">
          <span>
            <span className="block text-muted-foreground">{t('landing.mock.collected')}</span>
            <span className="font-bold">6.200.000 ₫</span>
          </span>
          <span className="text-right">
            <span className="block text-muted-foreground">{t('landing.mock.remaining')}</span>
            <span className="font-bold text-accent-soft-foreground">3.800.000 ₫</span>
          </span>
        </div>
      </div>
      <FakeQr className="mx-auto mt-auto size-20 rounded-lg p-1.5" />
    </PhoneFrame>
  );
}

const QR_SIZE = 21;
/** Pseudo-random modules around the three finder squares; deterministic so renders are stable. */
const QR_MODULES = Array.from({ length: QR_SIZE * QR_SIZE }, (_, index) => {
  const x = index % QR_SIZE;
  const y = Math.floor(index / QR_SIZE);
  const inFinder = (x < 8 && y < 8) || (x >= QR_SIZE - 8 && y < 8) || (x < 8 && y >= QR_SIZE - 8);
  const hash = (Math.imul(x + 1, 2654435761) ^ Math.imul(y + 1, 40503)) >>> 7;
  return !inFinder && hash % 100 < 46 ? ([x, y] as const) : null;
}).filter((cell) => cell !== null);

/** Illustrative QR code (not scannable). */
export function FakeQr({ className }: { className?: string }) {
  return (
    <svg
      viewBox={`0 0 ${QR_SIZE} ${QR_SIZE}`}
      shapeRendering="crispEdges"
      aria-hidden="true"
      className={cn('bg-white', className)}
    >
      {[
        [0, 0],
        [QR_SIZE - 7, 0],
        [0, QR_SIZE - 7],
      ].map(([x = 0, y = 0]) => (
        <g key={`${x}-${y}`}>
          <rect x={x} y={y} width="7" height="7" fill="#121a1d" />
          <rect x={x + 1} y={y + 1} width="5" height="5" fill="#fff" />
          <rect x={x + 2} y={y + 2} width="3" height="3" fill="#121a1d" />
        </g>
      ))}
      {QR_MODULES.map(([x, y]) => (
        <rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" fill="#121a1d" />
      ))}
    </svg>
  );
}

export function GoScreen() {
  const { t } = useTranslation();
  return (
    <PhoneFrame>
      <p className="font-bold text-primary uppercase">{t('landing.mock.today')}</p>
      <p className="text-sm font-extrabold">{t('landing.mock.dayLabel', { n: 2 })} · Hội An</p>
      <div className="flex items-center gap-2 rounded-xl bg-accent-soft p-2 font-bold text-accent-soft-foreground">
        <Bell className="size-4" />
        {t('landing.mock.reminder')}
      </div>
      <div className="relative h-24 overflow-hidden rounded-2xl">
        <Photo name="hoian" sizes="200px" className="size-full" />
        <span className="absolute bottom-2 left-2 inline-flex items-center gap-1 rounded-full bg-black/55 px-2 py-0.5 font-bold text-white">
          <MapPin className="size-3" />
          {t('landing.mock.lanterns')}
        </span>
      </div>
      <div className="grid gap-1.5 rounded-2xl bg-surface p-2.5 shadow-sm">
        <div className="flex justify-between font-extrabold">
          <span>{t('landing.mock.packing')}</span>
          <span className="text-primary">{t('landing.mock.packed', { done: 9, total: 14 })}</span>
        </div>
        <div className="h-2 overflow-hidden rounded-full bg-surface-sunken">
          <div className="h-full w-[64%] rounded-full bg-sun" />
        </div>
      </div>
      <Row icon={<Waves />} title={t('landing.mock.beach')} meta="16:30" />
    </PhoneFrame>
  );
}

export function KeepScreen() {
  const { t } = useTranslation();
  return (
    <div aria-hidden="true" className="relative w-[15rem] sm:w-[16.5rem]">
      <div className="overflow-hidden rounded-2xl bg-[#fff9f2] text-[0.65rem] text-[#2f2a26] shadow-pop">
        <div className="relative h-24">
          <Photo name="halong" sizes="264px" className="size-full" />
          <div className="absolute inset-0 bg-gradient-to-t from-[#fff9f2] to-transparent" />
        </div>
        <div className="grid gap-2 px-4 pb-4">
          <p className="text-base leading-tight font-black">{t('landing.mock.tripName')}</p>
          <div className="grid grid-cols-2 gap-1.5">
            <span className="rounded-lg bg-[#fbe8dc] p-1.5 font-bold">20/12 – 23/12</span>
            <span className="rounded-lg bg-[#fcf2d6] p-1.5 font-bold">
              {t('landing.mock.members')}
            </span>
          </div>
          <span className="w-full rounded-lg bg-[#f7d987] py-1 text-center font-black text-[#4b3a10]">
            ✦ {t('landing.steps.items.plan.title')} ✦
          </span>
          {[t('landing.mock.flight'), t('landing.mock.breakfast'), t('landing.mock.beach')].map(
            (title) => (
              <span key={title} className="rounded-lg bg-[#fbe8dc] px-2 py-1.5 font-semibold">
                {title}
              </span>
            ),
          )}
        </div>
      </div>
      <div className="absolute -right-4 -bottom-5 grid gap-1.5">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-surface px-3 py-1.5 text-xs font-bold text-foreground shadow-pop">
          <FileText className="size-4 text-accent" /> PDF · {t('landing.mock.pages')}
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-surface px-3 py-1.5 text-xs font-bold text-foreground shadow-pop">
          <FileSpreadsheet className="size-4 text-success" /> Excel
        </span>
      </div>
    </div>
  );
}
