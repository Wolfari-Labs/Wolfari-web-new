import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Accordion } from 'radix-ui';
import { Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { AskBar } from '../ask-bar';
import { LoopVideo, Reveal } from '../media';
import { SectionHeading } from './destinations';

const QUESTIONS = ['free', 'money', 'privacy', 'mobile', 'export', 'data'] as const;

export function Faq() {
  const { t } = useTranslation();
  return (
    <section
      id="faq"
      className="mx-auto grid max-w-6xl scroll-mt-24 gap-10 px-4 py-24 sm:px-6 lg:grid-cols-[1fr_1.4fr]"
    >
      <Reveal>
        <SectionHeading lead={t('landing.faq.titleLead')} accent={t('landing.faq.titleAccent')} />
      </Reveal>
      <Accordion.Root
        type="single"
        collapsible
        className="divide-y divide-border border-y border-border"
      >
        {QUESTIONS.map((key) => (
          <Accordion.Item key={key} value={key}>
            <Accordion.Header>
              <Accordion.Trigger className="group flex min-h-16 w-full items-center justify-between gap-4 py-4 text-left text-lg font-bold text-ink">
                {t(`landing.faq.items.${key}.q`)}
                <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary-soft-foreground transition-transform group-data-[state=open]:rotate-45">
                  <Plus className="size-5" aria-hidden="true" />
                </span>
              </Accordion.Trigger>
            </Accordion.Header>
            <Accordion.Content className="pb-5 text-muted-foreground">
              <p className="max-w-xl">{t(`landing.faq.items.${key}.a`)}</p>
            </Accordion.Content>
          </Accordion.Item>
        ))}
      </Accordion.Root>
    </section>
  );
}

export function FinalCta() {
  const { t } = useTranslation();
  return (
    <section className="relative isolate mx-2 overflow-hidden rounded-[2.5rem] px-4 py-24 text-center sm:mx-4 sm:py-32">
      <LoopVideo name="cta" className="absolute inset-0 -z-20 size-full" />
      <div className="absolute inset-0 -z-10 bg-gradient-to-b from-[#0f3a45]/55 via-[#0f3a45]/65 to-[#0f3a45]/90" />
      <Reveal className="mx-auto max-w-3xl text-white">
        <p className="font-semibold text-white/85">{t('landing.cta.eyebrow')}</p>
        <h2 className="mt-4 font-serif text-[clamp(2.6rem,7vw,5.25rem)] leading-[1] font-semibold tracking-[-0.02em]">
          {t('landing.cta.titleLead')}{' '}
          <span className="font-normal italic">{t('landing.cta.titleAccent')}</span>
        </h2>
        <AskBar size="md" className="mx-auto mt-10 max-w-xl text-left" />
        <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row">
          <Button asChild size="lg">
            <Link to="/register">{t('landing.cta.primary')}</Link>
          </Button>
          <Button
            asChild
            size="lg"
            variant="outline"
            className="border-white/60 bg-white/10 text-white backdrop-blur hover:bg-white/20"
          >
            <Link to="/login">{t('landing.cta.secondary')}</Link>
          </Button>
        </div>
      </Reveal>
    </section>
  );
}
