import { useTranslation } from 'react-i18next';
import { FileText } from 'lucide-react';
import { LockKeyhole } from '@/components/brand/icons';
import { PANEL, PANEL_CONTAINER } from '@/components/layout/page-grid';
import { cn } from '@/lib/utils';
import { Photo, Reveal } from '../media';
import { FeatureLine, SectionHeading } from '../section-heading';

const FEATURES = [
  ['pdf', FileText, 'bg-accent-soft text-accent-soft-foreground'],
  ['private', LockKeyhole, 'bg-info-soft text-info'],
] as const;

/** Back to front; each page is a real export of the sample trip (see public/media/CREDITS.md). */
const PAGES = [
  { name: 'export-cover', position: 'top-0 left-0' },
  { name: 'export-timeline', position: 'top-[6%] left-[39%]' },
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
                      'absolute h-auto w-[56%] rounded-xl shadow-pop ring-1 ring-black/5',
                      position,
                    )}
                  />
                ))}
              </div>
            </div>
          </Reveal>
        </div>
      </div>
    </section>
  );
}
