import { Hero } from './sections/hero';
import { Destinations } from './sections/destinations';
import { Steps } from './sections/steps';
import { Everything, SampleTrips } from './sections/showcase';
import { Faq, FinalCta } from './sections/closing';

/**
 * Story-led landing page: hero, destinations and city guides, the five steps of a group trip,
 * everything in the app, sample itineraries, FAQ and a closing call to action.
 */
export function LandingPage() {
  return (
    <>
      <Hero />
      <Destinations />
      <Steps />
      <Everything />
      <SampleTrips />
      <Faq />
      <FinalCta />
    </>
  );
}
