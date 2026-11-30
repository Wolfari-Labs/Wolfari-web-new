import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { WolfMark } from '@/components/brand/logo';

/** Phase 1 hero. The full story-led landing page arrives in Phase 2. */
export function LandingPage() {
  const { t } = useTranslation();
  return (
    <section className="relative overflow-hidden">
      <div
        aria-hidden="true"
        className="absolute inset-x-0 -top-32 -z-10 h-[32rem] bg-[radial-gradient(60%_60%_at_50%_0%,var(--primary-soft),transparent_70%)]"
      />
      <div className="mx-auto flex max-w-3xl flex-col items-center px-4 py-20 text-center sm:py-28">
        <WolfMark className="size-16" />
        <p className="mt-6 font-semibold text-primary">{t('common.tagline')}</p>
        <h1 className="mt-3 text-4xl font-extrabold tracking-tight sm:text-6xl">
          {t('landing.heroTitle')}
        </h1>
        <p className="mt-5 max-w-xl text-lg text-muted-foreground">{t('landing.heroBody')}</p>
        <div className="mt-8 flex flex-col gap-3 sm:flex-row">
          <Button asChild size="lg">
            <Link to="/register">{t('landing.cta')}</Link>
          </Button>
          <Button asChild size="lg" variant="outline">
            <Link to="/login">{t('landing.secondaryCta')}</Link>
          </Button>
        </div>
      </div>
    </section>
  );
}
