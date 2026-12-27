import { useMutation } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useRepositories } from '@/app/repositories';
import { errorMessageKey } from '@/components/ui/states';
import { isApiError } from '@/lib/api/client';
import { formatPlanDay } from '@/features/plan/format';
import { workbook, XLSX_TYPE } from '@/lib/xlsx';
import { foldText } from './dashboard-model';
import { planSheets } from './plan-xlsx';
import { useKeepExport } from './saved-exports';
import type { Trip } from './trips-repository';

/** A readable reason the server could not make the PDF. */
export function pdfErrorKey(error: unknown) {
  if (isApiError(error, 'STATE_CONFLICT')) return 'tripAccount.pdf.tooLarge' as const;
  if (isApiError(error) && error.status === 503) return 'tripAccount.pdf.busy' as const;
  return errorMessageKey(error);
}

/** `wolfari-da-nang-hoi-an.pdf`: the trip name without accents, safe on every system. */
export function planFileName(trip: Pick<Trip, 'name'>, extension: 'pdf' | 'xlsx') {
  const slug = foldText(trip.name)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/, '');
  return `wolfari-${slug || 'ke-hoach'}.${extension}`;
}
export const pdfFileName = (trip: Pick<Trip, 'name'>) => planFileName(trip, 'pdf');

/** Saves a downloaded file through a temporary link, then frees its object URL. */
export function saveFile(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Fetches the current plan as PDF (any current member) and saves it on this device. */
export function usePlanPdf(trip: Trip) {
  const { trips } = useRepositories();
  const keep = useKeepExport(trip.id);
  return useMutation({
    mutationFn: () => trips.planPdf(trip.id),
    onSuccess: (blob) => {
      saveFile(blob, pdfFileName(trip));
      void keep(blob, pdfFileName(trip));
    },
  });
}

/** Builds the current plan as an Excel file in the browser and saves it on this device. */
export function usePlanXlsx(trip: Trip) {
  const { trips, plan } = useRepositories();
  const { t, i18n } = useTranslation();
  const keep = useKeepExport(trip.id);
  return useMutation({
    mutationFn: async () => {
      const [current, members] = await Promise.all([
        plan.get(trip.id),
        // Names are a nicety: without them the file is still complete.
        trips.members(trip.id).catch(() => []),
      ]);
      const names = new Map(members.map((member) => [member.id, member.display_name ?? '']));
      const column = (key: ColumnKey) => t(`tripAccount.xlsx.columns.${key}`);
      const columns = (keys: ColumnKey[]) => keys.map(column);
      const bytes = workbook(
        planSheets(trip, current, {
          sheets: {
            itinerary: t('tripAccount.xlsx.sheets.itinerary'),
            places: t('tripAccount.xlsx.sheets.places'),
            packing: t('tripAccount.xlsx.sheets.packing'),
            outfits: t('tripAccount.xlsx.sheets.outfits'),
          },
          itinerary: columns([
            'day',
            'start',
            'end',
            'activity',
            'type',
            'place',
            'address',
            'note',
            'status',
          ]),
          places: columns(['place', 'address', 'latitude', 'longitude']),
          packing: columns(['item', 'quantity', 'unit', 'list', 'person', 'due', 'note', 'status']),
          outfits: columns(['appliesTo', 'outfit', 'note']),
          unscheduled: t('tripAccount.xlsx.unscheduled'),
          done: t('tripAccount.xlsx.completed'),
          todo: t('tripAccount.xlsx.todo'),
          wholeTrip: t('tripAccount.xlsx.wholeTrip'),
          date: (day) =>
            formatPlanDay(day, i18n.language, {
              weekday: 'short',
              day: '2-digit',
              month: '2-digit',
              year: 'numeric',
            }),
          type: (code) => t(`planTools.activity.kinds.${code as 'OTHER'}`, { defaultValue: code }),
          member: (id) => names.get(id) || t('fund.member'),
        }),
      );
      return new Blob([bytes], { type: XLSX_TYPE });
    },
    onSuccess: (blob) => {
      saveFile(blob, planFileName(trip, 'xlsx'));
      void keep(blob, planFileName(trip, 'xlsx'));
    },
  });
}
type ColumnKey =
  | 'day'
  | 'start'
  | 'end'
  | 'activity'
  | 'type'
  | 'place'
  | 'address'
  | 'note'
  | 'status'
  | 'latitude'
  | 'longitude'
  | 'item'
  | 'quantity'
  | 'unit'
  | 'list'
  | 'person'
  | 'due'
  | 'appliesTo'
  | 'outfit';
