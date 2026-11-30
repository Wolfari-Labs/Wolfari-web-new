import { useEffect } from 'react';
import { useLocation } from 'react-router';
import { Hero } from './sections/hero';
import { Destinations } from './sections/destinations';
import { Steps } from './sections/steps';
import { FundSpotlight } from './sections/fund';
import { PriceWatchSpotlight } from './sections/price-watch';
import { ExportSpotlight } from './sections/export';
import { Everything, SampleTrips } from './sections/showcase';
import { Faq, FinalCta } from './sections/closing';

/**
 * Story-led landing page: hero, destinations and city guides, the five steps of a group trip,
 * close-ups of the shared fund, fare watch and PDF/Excel export, everything in the app, sample
 * itineraries, FAQ and a closing call to action. Open sections and rounded panels alternate, and
 * all of them sit on the same page grid (see components/layout/page-grid.ts).
 */
export function LandingPage() {
  const { hash } = useLocation();
  useEffect(() => {
    if (!hash) return;
    // This page is a lazy chunk, so the browser's own jump to /#section ran before it existed.
    document.getElementById(decodeURIComponent(hash.slice(1)))?.scrollIntoView();
  }, [hash]);
  return (
    <>
      <Hero />
      <Destinations />
      <Steps />
      <FundSpotlight />
      <PriceWatchSpotlight />
      <ExportSpotlight />
      <Everything />
      <SampleTrips />
      <Faq />
      <FinalCta />
    </>
  );
}
