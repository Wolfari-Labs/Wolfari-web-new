import { useRef } from 'react';
import { useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { ChevronRight, LogOut, Moon, Sun } from 'lucide-react';
import { CalendarDays, Compass, Map, Settings, Ticket } from '@/components/brand/icons';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSwitch,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { GrowCard, GrowRing } from '@/components/ui/grow-card';
import grow from '@/components/ui/grow.module.css';
import { MyAvatar } from '@/features/account/components/profile-avatar';
import { useSession } from '@/features/auth/session';
import { LANGUAGES, setLanguage, type Language } from '@/i18n';
import { config } from '@/lib/config';
import { cn } from '@/lib/utils';
import { sweepTheme, useTheme } from './preferences';

const ROW =
  'gap-3 text-[15px] data-[highlighted]:[&_svg]:[transform:scale(1.14)_rotate(-5deg)] [&_svg]:size-[22px] [&_svg]:transition-[transform] [&_svg]:duration-200 motion-reduce:[&_svg]:[transform:none]!';
const LINE = 'mx-3 my-1.5';

/**
 * The signed-in person's menu: their name leads to the profile, then where to go, language, light
 * or dark, and log out. Notifications have their own bell right beside it.
 */
export function AccountMenu() {
  const { t, i18n } = useTranslation();
  const { profile, logout } = useSession();
  const navigate = useNavigate();
  const theme = useTheme();
  const button = useRef<HTMLButtonElement>(null);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        ref={button}
        className={cn(
          grow.face,
          'inline-flex size-10 shrink-0 items-center justify-center rounded-full',
        )}
        aria-label={t('nav.account')}
      >
        <GrowRing />
        <span aria-hidden="true" className={cn(grow.nod, 'inline-flex')}>
          <MyAvatar />
        </span>
      </DropdownMenuTrigger>
      <DropdownMenuContent collisionPadding={8} className={cn(grow.frame, 'w-72 [--corner:20px]')}>
        <GrowCard
          button={button}
          className="max-h-(--radix-dropdown-menu-content-available-height) p-2"
        >
          <DropdownMenuItem
            data-row=""
            className="group gap-3 rounded-[14px] py-2 pr-2.5 pl-2"
            textValue={t('nav.profile')}
            onSelect={() => navigate('/app/profile')}
          >
            <span aria-hidden="true" className="inline-flex">
              <MyAvatar className="size-11 text-base" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="sr-only">{t('nav.profile')}</span>
              <span className="block truncate text-base font-semibold">{profile?.full_name}</span>
              <span className="block truncate text-[13px] font-normal text-muted-foreground">
                {profile?.email}
              </span>
            </span>
            <ChevronRight
              aria-hidden="true"
              className="size-[18px]! transition-[translate] duration-200 group-data-[highlighted]:translate-x-[3px]"
            />
          </DropdownMenuItem>
          <DropdownMenuSeparator data-row="" className={LINE} />
          <DropdownMenuItem data-row="" className={ROW} onSelect={() => navigate('/app')}>
            <Map aria-hidden="true" />
            {t('nav.myTrips')}
          </DropdownMenuItem>
          <DropdownMenuItem data-row="" className={ROW} onSelect={() => navigate('/app/calendar')}>
            <CalendarDays aria-hidden="true" />
            {t('nav.calendar')}
          </DropdownMenuItem>
          {config.features.discover && (
            <DropdownMenuItem
              data-row=""
              className={ROW}
              onSelect={() => navigate('/app/discover')}
            >
              <Compass aria-hidden="true" />
              {t('nav.discover')}
            </DropdownMenuItem>
          )}
          <DropdownMenuItem data-row="" className={ROW} onSelect={() => navigate('/invitations')}>
            <Ticket aria-hidden="true" />
            {t('invitation.enter.title')}
          </DropdownMenuItem>
          <DropdownMenuItem data-row="" className={ROW} onSelect={() => navigate('/app/settings')}>
            <Settings aria-hidden="true" />
            {t('nav.settings')}
          </DropdownMenuItem>
          <DropdownMenuSeparator data-row="" className={LINE} />
          <DropdownMenuSwitch
            data-row=""
            className="pr-2 pl-3 text-[15px] font-medium"
            label={t('language.label')}
            value={i18n.language as Language}
            choices={LANGUAGES.map((language) => ({
              value: language,
              name: t(`language.${language}`),
              face: language.toUpperCase(),
            }))}
            onChange={setLanguage}
          />
          <DropdownMenuSwitch
            data-row=""
            className="pr-2 pl-3 text-[15px] font-medium"
            label={t('settings.tabs.appearance')}
            value={theme}
            choices={[
              { value: 'light', name: t('theme.light'), face: <Sun aria-hidden="true" /> },
              { value: 'dark', name: t('theme.dark'), face: <Moon aria-hidden="true" /> },
            ]}
            onChange={sweepTheme}
          />
          <DropdownMenuSeparator data-row="" className={LINE} />
          <DropdownMenuItem
            data-row=""
            className={ROW}
            onSelect={() => {
              void logout().then(() => navigate('/', { replace: true }));
            }}
          >
            <LogOut aria-hidden="true" />
            {t('nav.logout')}
          </DropdownMenuItem>
        </GrowCard>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
