import { useMutation } from '@tanstack/react-query';
import { useRepositories } from '@/app/repositories';
import { errorMessageKey } from '@/components/ui/states';
import { isApiError } from '@/lib/api/client';
import { foldText } from './dashboard-model';
import type { Trip } from './trips-repository';

/** A readable reason the server could not make the PDF. */
export function pdfErrorKey(error: unknown) {
  if (isApiError(error, 'STATE_CONFLICT')) return 'tripAccount.pdf.tooLarge' as const;
  if (isApiError(error) && error.status === 503) return 'tripAccount.pdf.busy' as const;
  return errorMessageKey(error);
}

/** `wolfari-da-nang-hoi-an.pdf`: the trip name without accents, safe on every system. */
export function pdfFileName(trip: Pick<Trip, 'name'>) {
  const slug = foldText(trip.name)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/, '');
  return `wolfari-${slug || 'ke-hoach'}.pdf`;
}

/** Saves a downloaded file through a temporary link, then frees its object URL. */
function saveFile(blob: Blob, name: string) {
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
  return useMutation({
    mutationFn: () => trips.planPdf(trip.id),
    onSuccess: (blob) => saveFile(blob, pdfFileName(trip)),
  });
}
