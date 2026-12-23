import { useTranslation } from 'react-i18next';
import { intlLocale } from '@/lib/format';

const ZONE = 'Asia/Ho_Chi_Minh';

/** Dates in Vietnam time, whatever the operator's machine is set to. */
export function useWhen() {
  const { i18n } = useTranslation();
  return (iso: string, withTime = true) =>
    new Intl.DateTimeFormat(intlLocale(i18n.language), {
      dateStyle: 'medium',
      ...(withTime ? { timeStyle: 'short' as const } : {}),
      timeZone: ZONE,
    }).format(new Date(iso));
}
