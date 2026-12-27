import { useId, type SVGProps } from 'react';
import { cn } from '@/lib/utils';

/**
 * Photos already in public/media/img (credits in public/media/CREDITS.md), and the part of each
 * to keep when it is cropped to a wide strip.
 */
const PHOTOS: Record<string, [name: string, position: string]> = {
  HAN: ['hanoi', '50% 75%'],
  DAD: ['danang', '50% 67%'],
  SGN: ['saigon', '25% 40%'],
  PQC: ['phuquoc', '45% 40%'],
  HUI: ['hue', '55% 70%'],
  DLI: ['dalat', '40% 30%'],
  VDO: ['halong', '35% 60%'],
};

/** A plane flying to the right. */
export function PlaneMark(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="-20 -20 40 40" fill="currentColor" aria-hidden="true" {...props}>
      <path d="M15-1.7c2 0 3.6.8 3.6 1.7s-1.6 1.7-3.6 1.7H5.2l-7.6 10.6h-3.9l3.6-10.6h-6.6l-3 3.8h-3.3l1.8-5.5-1.8-5.5h3.3l3 3.8h6.6l-3.6-10.6h3.9l7.6 10.6z" />
    </svg>
  );
}

/** For a place without a photo: a small airport at sunset. */
function AirportScene({ className }: { className?: string }) {
  const sky = useId();
  return (
    <svg
      viewBox="0 0 640 390"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
      className={className}
    >
      <defs>
        <linearGradient id={sky} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#7cc7e8" />
          <stop offset="0.55" stopColor="#fbe3b6" />
          <stop offset="1" stopColor="#f8b98a" />
        </linearGradient>
      </defs>
      <path fill={`url(#${sky})`} d="M0 0h640v390H0z" />
      <circle cx="452" cy="196" r="46" fill="#fff3cf" />
      <path d="M0 250q90-54 178-26t150-6 146 8 166-22v80H0z" fill="#5fa9a5" />
      <path d="M0 272h640v118H0z" fill="#2f6f73" />
      <path d="M96 262h196v34H96z" fill="#f4f7f2" />
      <path d="M84 262q110-44 220 0z" fill="#17606a" />
      <path d="M108 272h172v12H108z" fill="#8fd0dc" />
      <path d="M338 188h40l-6 24h-28z" fill="#17606a" />
      <path d="M334 180h48v10h-48zM349 212h18v84h-18z" fill="#f4f7f2" />
      <path d="M0 390l250-86h140l250 86z" fill="#24555c" />
      <path d="M318 312h4l4 16h-12zM312 338h16l6 26h-28z" fill="#f4f7f2" />
      <g transform="translate(236 170) rotate(-14)">
        <PlaneMark x={-40} y={-40} width={80} height={80} fill="#fff" />
      </g>
    </svg>
  );
}

function Place({ code }: { code: string }) {
  const photo = PHOTOS[code];
  if (!photo) return <AirportScene className="size-full" />;
  return (
    <img
      src={`/media/img/${photo[0]}-640.webp`}
      alt=""
      loading="lazy"
      decoding="async"
      className="size-full object-cover"
      style={{ objectPosition: photo[1] }}
    />
  );
}

/**
 * Where a flight leaves from and where it lands, side by side with a slanted cut between them.
 * Decorative: the route is always written next to it. Fills its positioned parent.
 */
export function CityPair({
  origin,
  destination,
  className,
}: {
  origin: string;
  destination: string;
  className?: string;
}) {
  if (!origin && !destination)
    return (
      <span aria-hidden="true" className={cn('absolute inset-0', className)}>
        <AirportScene className="size-full" />
      </span>
    );
  // Each half is a little over 50% wide, so its subject stays in the middle of its own side.
  return (
    <span aria-hidden="true" className={cn('absolute inset-0 bg-white', className)}>
      <span className="absolute inset-y-0 left-0 w-[58%] [clip-path:polygon(0_0,97.6%_0,73.4%_100%,0_100%)]">
        <Place code={origin} />
      </span>
      <span className="absolute inset-y-0 right-0 w-[58%] [clip-path:polygon(26.6%_0,100%_0,100%_100%,2.4%_100%)]">
        <Place code={destination} />
      </span>
    </span>
  );
}
