import { useTranslation } from 'react-i18next';
import { FileSpreadsheet, FileText, Info, LockKeyhole } from 'lucide-react';
import { PANEL, PANEL_CONTAINER } from '@/components/layout/page-grid';
import { cn } from '@/lib/utils';
import { Photo, Reveal } from '../media';
import { FeatureLine, SectionHeading } from '../section-heading';

const FEATURES = [
  ['pdf', FileText, 'bg-accent-soft text-accent-soft-foreground'],
  ['excel', FileSpreadsheet, 'bg-success-soft text-success'],
  ['private', LockKeyhole, 'bg-info-soft text-info'],
] as const;

/** Back to front; each page is a real export of the sample trip (see public/media/CREDITS.md). */
const PAGES = [
  { name: 'export-cover', position: 'top-0 left-0' },
  { name: 'export-timeline', position: 'top-[6%] left-[27%]' },
  { name: 'export-fund', position: 'top-[12%] left-[54%]' },
] as const;

/** The real export is Vietnamese, so the sheet keeps its Vietnamese names in both languages. */
const TRIP = 'Đà Nẵng – Hội An mùa lễ hội 2026';
const SHEETS = [
  'Tổng quan',
  'Lịch trình',
  'Địa điểm',
  'Thành viên',
  'Hành lý',
  'Dress code',
  'Quỹ chung',
];
const ROWS = [
  ['Ngày 1', '06:30', 'Bay HAN -> DAD (VN125)', 'Sân bay Đà Nẵng'],
  ['Ngày 1', '09:00', 'Ăn sáng mì Quảng', 'Mì Quảng Bà Mua'],
  ['Ngày 1', '14:00', 'Check-in khách sạn ven biển', 'Bãi biển Mỹ Khê'],
  ['Ngày 1', '16:30', 'Tắm biển & ngắm hoàng hôn', 'Bãi biển Mỹ Khê'],
  ['Ngày 2', '08:00', 'Cả ngày ở Bà Nà Hills', 'Sun World Bà Nà Hills'],
] as const;

export function ExportSpotlight() {
  const { t } = useTranslation();
  return (
    <section id="export" className={cn(PANEL, 'scroll-mt-24 bg-cream py-20 sm:py-28')}>
      <div className={PANEL_CONTAINER}>
        <Reveal>
          <SectionHeading
            eyebrow={t('landing.exports.eyebrow')}
            lead={t('landing.exports.titleLead')}
            accent={t('landing.exports.titleAccent')}
            body={t('landing.exports.body')}
          />
        </Reveal>
        <div className="mt-14 grid grid-cols-1 items-center gap-12 lg:grid-cols-12 lg:gap-10">
          <div className="lg:col-span-5">
            <ul className="grid gap-7">
              {FEATURES.map(([key, Icon, tone]) => (
                <FeatureLine
                  key={key}
                  tone={tone}
                  icon={<Icon />}
                  title={t(`landing.exports.features.${key}.title`)}
                  body={t(`landing.exports.features.${key}.body`)}
                />
              ))}
            </ul>
            <p className="mt-9 flex gap-2.5 rounded-2xl border border-border bg-surface p-4 text-sm text-muted-foreground">
              <Info className="mt-0.5 size-4 shrink-0 text-info" aria-hidden="true" />
              {t('landing.exports.note')}
            </p>
          </div>
          <Reveal delay={120} className="lg:col-span-7">
            <div className="relative sm:pb-10">
              <div
                role="img"
                aria-label={t('landing.exports.pagesAlt')}
                className="relative aspect-[100/74] w-full"
              >
                {PAGES.map(({ name, position }) => (
                  <Photo
                    key={name}
                    name={name}
                    sizes="(min-width: 1024px) 18rem, 46vw"
                    className={cn(
                      'absolute h-auto w-[46%] rounded-xl shadow-pop ring-1 ring-black/5',
                      position,
                    )}
                  />
                ))}
              </div>
              <ExcelSheet />
            </div>
          </Reveal>
        </div>
      </div>
    </section>
  );
}

/** Mock of the Excel export's "Lịch trình" sheet, using its real column names. */
function ExcelSheet() {
  return (
    <div
      aria-hidden="true"
      className="relative mt-4 overflow-hidden rounded-2xl bg-surface text-[0.7rem] text-foreground shadow-pop ring-1 ring-black/5 sm:absolute sm:bottom-0 sm:left-[-1.5rem] sm:mt-0 sm:w-[62%]"
    >
      <div className="flex items-center gap-2 bg-[#1d6f42] px-3 py-2 text-xs font-bold text-white">
        <FileSpreadsheet className="size-4 shrink-0" />
        <span className="truncate">Lịch trình · {TRIP}</span>
      </div>
      <table className="w-full table-fixed border-collapse">
        <colgroup>
          <col className="w-[17%]" />
          <col className="w-[15%]" />
          <col />
          <col className="w-[30%]" />
        </colgroup>
        <thead>
          <tr className="bg-[#fde9b5] text-left text-[#4b3a10] dark:bg-[#3a3012] dark:text-[#f8d98f]">
            {['Ngày', 'Bắt đầu', 'Hoạt động', 'Địa điểm'].map((header) => (
              <th key={header} className="px-2.5 py-1.5 font-bold">
                {header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {ROWS.map((row) => (
            <tr
              key={row[2]}
              className={cn('border-t border-border', row[0] === 'Ngày 2' && 'bg-surface-muted')}
            >
              {row.map((cell, index) => (
                <td
                  key={index}
                  className={cn('truncate px-2.5 py-1.5', index === 2 && 'font-semibold')}
                >
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <div className="flex gap-px overflow-hidden border-t border-border bg-surface-muted whitespace-nowrap">
        {SHEETS.map((sheet) => (
          <span
            key={sheet}
            className={cn(
              'px-2.5 py-1.5 font-semibold',
              sheet === 'Lịch trình'
                ? 'border-b-2 border-[#1d6f42] bg-surface text-[#1d6f42] dark:text-[#57c58a]'
                : 'text-muted-foreground',
            )}
          >
            {sheet}
          </span>
        ))}
      </div>
    </div>
  );
}
