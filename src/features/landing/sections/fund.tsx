import { useTranslation } from 'react-i18next';
import { Check, CircleDashed, History, QrCode, ShieldCheck } from 'lucide-react';
import { BadgeCheck, BellRing, Clock, Receipt } from '@/components/brand/icons';
import { PANEL, PANEL_CONTAINER } from '@/components/layout/page-grid';
import { Avatar } from '@/components/ui/avatar';
import { formatVnd } from '@/lib/format';
import { cn } from '@/lib/utils';
import { Reveal } from '../media';
import { FakeQr, SAMPLE_MEMBERS } from '../mockups';
import { FeatureLine, SectionHeading } from '../section-heading';

type Status = 'paid' | 'pending' | 'due';
const STATUS: Record<Status, { icon: typeof Check; className: string }> = {
  paid: { icon: Check, className: 'bg-success-soft text-success' },
  pending: { icon: Clock, className: 'bg-warning-soft text-warning' },
  due: { icon: CircleDashed, className: 'bg-accent-soft text-accent-soft-foreground' },
};
/** Sample fund: five members owe 2,000,000 each; three have paid, 2,350,000 is spent. */
const CONTRIBUTIONS: Status[] = ['paid', 'paid', 'paid', 'pending', 'due'];
const SHARE = 2_000_000;
const BUDGET = SHARE * CONTRIBUTIONS.length;
const COLLECTED = SHARE * CONTRIBUTIONS.filter((status) => status === 'paid').length;
const SPENT = 2_350_000;

const FEATURES = [
  ['qr', QrCode],
  ['auto', BadgeCheck],
  ['spend', Receipt],
  ['close', History],
] as const;

export function FundSpotlight() {
  const { t } = useTranslation();
  return (
    <section
      id="fund"
      className={cn(PANEL, 'relative isolate scroll-mt-24 bg-[#0f3a45] py-20 sm:py-28')}
    >
      <div
        aria-hidden="true"
        className="absolute -top-48 -left-40 -z-10 size-[36rem] rounded-full bg-[#13c892]/20 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="absolute -right-32 -bottom-48 -z-10 size-[32rem] rounded-full bg-[#7cb2f0]/15 blur-3xl"
      />
      <div className={PANEL_CONTAINER}>
        <Reveal>
          <SectionHeading
            onDark
            eyebrow={t('landing.fund.eyebrow')}
            lead={t('landing.fund.titleLead')}
            accent={t('landing.fund.titleAccent')}
            body={t('landing.fund.body')}
          />
        </Reveal>
        <div className="mt-14 grid grid-cols-1 items-center gap-12 lg:grid-cols-12 lg:gap-10">
          <div className="lg:col-span-5">
            <ul className="grid gap-7">
              {FEATURES.map(([key, Icon]) => (
                <FeatureLine
                  key={key}
                  onDark
                  icon={<Icon />}
                  title={t(`landing.fund.features.${key}.title`)}
                  body={t(`landing.fund.features.${key}.body`)}
                />
              ))}
            </ul>
            <p className="mt-9 inline-flex items-center gap-2 rounded-full bg-white/10 px-4 py-2 text-sm font-semibold text-white">
              <ShieldCheck className="size-4 text-[#9ff0d6]" aria-hidden="true" />
              {t('landing.fund.note')}
            </p>
          </div>
          <Reveal delay={120} className="lg:col-span-7">
            <FundBoard />
          </Reveal>
        </div>
      </div>
    </section>
  );
}

/** Illustrative fund screen with sample data (decorative; the text column says the same). */
function FundBoard() {
  const { t, i18n } = useTranslation();
  const vnd = (amount: number) => formatVnd(amount, i18n.language);
  return (
    <div
      aria-hidden="true"
      className="grid gap-4 text-foreground sm:grid-cols-[minmax(0,1fr)_13.5rem] sm:items-start"
    >
      <div className="rounded-[1.75rem] bg-surface p-5 shadow-pop sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-sm font-semibold text-muted-foreground">
              {t('landing.mock.tripName')}
            </p>
            <p className="text-lg font-extrabold text-ink">{t('landing.fund.mock.title')}</p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-success-soft px-2.5 py-1 text-xs font-bold text-success">
            <span className="size-1.5 rounded-full bg-current" />
            {t('landing.fund.mock.open')}
          </span>
        </div>
        <p className="mt-5 text-sm text-muted-foreground">{t('landing.fund.mock.balance')}</p>
        <p className="text-[2.25rem] leading-tight font-black tracking-tight text-ink tabular-nums">
          {vnd(COLLECTED - SPENT)}
        </p>
        <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-surface-sunken">
          <div
            className="h-full rounded-full bg-primary"
            style={{ width: `${(COLLECTED / BUDGET) * 100}%` }}
          />
        </div>
        <p className="mt-2 text-sm font-semibold text-muted-foreground">
          {t('landing.fund.mock.collected', { amount: vnd(COLLECTED), target: vnd(BUDGET) })}
        </p>
        <dl className="mt-4 grid grid-cols-2 gap-2">
          {(
            [
              ['budget', BUDGET],
              ['spent', SPENT],
            ] as const
          ).map(([key, amount]) => (
            <div key={key} className="rounded-2xl bg-surface-muted px-3.5 py-3">
              <dt className="text-xs font-semibold text-muted-foreground">
                {t(`landing.fund.mock.${key}`)}
              </dt>
              <dd className="font-bold text-ink tabular-nums">{vnd(amount)}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-5 flex justify-between text-xs font-bold tracking-wide text-muted-foreground uppercase">
          <span>{t('landing.fund.mock.contributions')}</span>
          <span className="normal-case">
            {t('landing.fund.mock.perPerson', { amount: vnd(SHARE) })}
          </span>
        </p>
        <ul className="mt-1 divide-y divide-border">
          {CONTRIBUTIONS.map((status, index) => {
            const name = SAMPLE_MEMBERS[index] ?? '';
            const { icon: Icon, className } = STATUS[status];
            return (
              <li key={name} className="flex items-center gap-3 py-2.5">
                <Avatar name={name} size="sm" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold">{name}</span>
                  {index === 0 && (
                    <span className="block text-xs text-muted-foreground">
                      {t('landing.fund.mock.holder')}
                    </span>
                  )}
                </span>
                <span
                  className={cn(
                    'inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold',
                    className,
                  )}
                >
                  <Icon className="size-3.5" />
                  {t(`landing.fund.mock.status.${status}`)}
                </span>
              </li>
            );
          })}
        </ul>
      </div>
      <div className="grid gap-4 sm:mt-12">
        <div className="flex items-start gap-3 rounded-2xl bg-surface p-3.5 shadow-pop">
          <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary-soft-foreground">
            <BellRing className="size-4" />
          </span>
          <span className="min-w-0">
            <span className="block text-sm leading-snug font-bold text-ink">
              {t('landing.fund.mock.toastTitle')}
            </span>
            <span className="mt-0.5 block text-xs text-muted-foreground">
              {t('landing.fund.mock.toastBody')}
            </span>
          </span>
        </div>
        <div className="rounded-2xl bg-surface p-4 shadow-pop">
          <p className="text-xs font-semibold text-muted-foreground">
            {t('landing.fund.mock.qrTitle')}
          </p>
          <p className="text-xl font-black text-ink tabular-nums">{vnd(SHARE)}</p>
          <FakeQr className="mx-auto mt-3 size-32 rounded-xl p-2 ring-1 ring-border" />
          <p className="mt-2 text-center text-xs font-semibold text-muted-foreground">
            VietQR · {t('landing.fund.mock.qrMemo', { memo: 'WF8K2Q' })}
          </p>
          <span className="mt-3 flex min-h-10 items-center justify-center rounded-full bg-primary px-3 text-sm font-bold text-primary-foreground">
            {t('landing.fund.mock.payos')}
          </span>
        </div>
      </div>
    </div>
  );
}
