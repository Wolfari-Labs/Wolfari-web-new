import { forwardRef, type ComponentType } from 'react';
import * as Lucide from 'lucide-react';
import type { LucideIcon, LucideProps } from 'lucide-react';
import { cn } from '@/lib/utils';
import { BRAND_ICONS, type BrandIconName } from './brand-icons';

/**
 * Drop-in replacements for the lucide icons that have a Wolfari brand counterpart: same names and
 * props, so a file only changes where it imports them from. Each renders the full-colour brand icon
 * plus the original stroke icon as a hidden twin; on solid buttons and banners (see `.brand-mono`
 * in index.css) the stroke twin shows instead, so the icon still takes the button's text colour.
 */
function brand(name: BrandIconName, fallback: ComponentType<LucideProps>): LucideIcon {
  const Icon = forwardRef<SVGSVGElement, LucideProps>(function BrandLucideIcon(
    {
      className,
      size,
      color: _color,
      strokeWidth: _strokeWidth,
      absoluteStrokeWidth: _abs,
      ...props
    },
    ref,
  ) {
    const Fallback = fallback;
    return (
      <>
        <svg
          ref={ref}
          viewBox="0 0 48 48"
          width={size ?? 24}
          height={size ?? 24}
          strokeLinecap="round"
          strokeLinejoin="round"
          focusable="false"
          {...props}
          data-icon={name}
          className={cn('brand-color', className)}
          // Static markup from the bundled icon set, never user input.
          dangerouslySetInnerHTML={{ __html: BRAND_ICONS[name] }}
        />
        <Fallback size={size} {...props} className={cn('brand-mono', className)} />
      </>
    );
  });
  Icon.displayName = `Brand(${name})`;
  return Icon as unknown as LucideIcon;
}

export const AlertTriangle = brand('warning', Lucide.AlertTriangle);
export const Backpack = brand('packing', Lucide.Backpack);
export const BadgeCheck = brand('success', Lucide.BadgeCheck);
export const BedDouble = brand('hotel', Lucide.BedDouble);
export const Bell = brand('bell', Lucide.Bell);
export const BellRing = brand('bell', Lucide.BellRing);
export const CalendarClock = brand('plan', Lucide.CalendarClock);
export const CalendarDays = brand('plan', Lucide.CalendarDays);
export const CalendarPlus = brand('plan', Lucide.CalendarPlus);
export const CalendarRange = brand('plan', Lucide.CalendarRange);
export const Camera = brand('camera', Lucide.Camera);
export const Car = brand('car', Lucide.Car);
export const CheckCircle2 = brand('success', Lucide.CheckCircle2);
export const ClipboardCheck = brand('tasks', Lucide.ClipboardCheck);
export const Clock = brand('clock', Lucide.Clock);
export const Clock3 = brand('clock', Lucide.Clock3);
export const CloudRain = brand('weather', Lucide.CloudRain);
export const CloudSun = brand('weather', Lucide.CloudSun);
export const Compass = brand('compass', Lucide.Compass);
export const Eye = brand('eye', Lucide.Eye);
export const FileDown = brand('export', Lucide.FileDown);
export const ImagePlus = brand('photo', Lucide.ImagePlus);
export const Info = brand('info', Lucide.Info);
export const Link2 = brand('link', Lucide.Link2);
export const ListChecks = brand('tasks', Lucide.ListChecks);
export const Lock = brand('closure', Lucide.Lock);
export const LockKeyhole = brand('closure', Lucide.LockKeyhole);
export const Mail = brand('invitation', Lucide.Mail);
export const MailPlus = brand('invitation', Lucide.MailPlus);
export const Map = brand('map', Lucide.Map);
export const MapPin = brand('pin', Lucide.MapPin);
export const Moon = brand('moon', Lucide.Moon);
export const Pencil = brand('edit', Lucide.Pencil);
export const PencilLine = brand('edit', Lucide.PencilLine);
export const Receipt = brand('receipt', Lucide.Receipt);
export const RefreshCw = brand('sync', Lucide.RefreshCw);
export const Route = brand('map', Lucide.Route);
export const Search = brand('search', Lucide.Search);
export const Share2 = brand('share', Lucide.Share2);
export const Shirt = brand('shirt', Lucide.Shirt);
export const Ticket = brand('ticket', Lucide.Ticket);
export const Trash2 = brand('trash', Lucide.Trash2);
export const TriangleAlert = brand('warning', Lucide.TriangleAlert);
export const UserRound = brand('user', Lucide.UserRound);
export const Users = brand('crew', Lucide.Users);
export const UtensilsCrossed = brand('food', Lucide.UtensilsCrossed);
export const Wallet = brand('fund', Lucide.Wallet);
export const XCircle = brand('error', Lucide.XCircle);
/** Not lucide names: brand icons with no lucide twin worth swapping, for new navigation. */
export const Trips = brand('trips', Lucide.Briefcase);
export const Overview = brand('home', Lucide.LayoutDashboard);
export const PriceWatch = brand('price', Lucide.Plane);
export const Settings = brand('settings', Lucide.Settings);
