import { useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { LogOut, ShieldCheck, Sun } from 'lucide-react';
import {
  Bell,
  CalendarDays,
  Compass,
  Map,
  Moon,
  Settings,
  UserRound,
} from '@/components/brand/icons';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { MyAvatar } from '@/features/account/components/profile-avatar';
import { useSession } from '@/features/auth/session';
import { LANGUAGES, setLanguage, type Language } from '@/i18n';
import { config } from '@/lib/config';
import { setTheme, useTheme } from './preferences';

/** The signed-in person's menu: where to go, language, light or dark, and log out. */
export function AccountMenu() {
  const { t, i18n } = useTranslation();
  const { profile, logout } = useSession();
  const navigate = useNavigate();
  const theme = useTheme();
  const name = profile?.full_name ?? '';
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className="inline-flex size-10 shrink-0 items-center justify-center rounded-full"
        aria-label={t('nav.account')}
      >
        <span aria-hidden="true">
          <MyAvatar />
        </span>
      </DropdownMenuTrigger>
      <DropdownMenuContent className="min-w-60">
        <DropdownMenuLabel>
          <span className="block truncate text-sm font-semibold text-foreground">{name}</span>
          <span className="block truncate font-normal">{profile?.email}</span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => navigate('/app/profile')}>
          <UserRound aria-hidden="true" />
          {t('nav.profile')}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => navigate('/app')}>
          <Map aria-hidden="true" />
          {t('nav.myTrips')}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => navigate('/app/calendar')}>
          <CalendarDays aria-hidden="true" />
          {t('nav.calendar')}
        </DropdownMenuItem>
        {config.features.discover && (
          <DropdownMenuItem onSelect={() => navigate('/app/discover')}>
            <Compass aria-hidden="true" />
            {t('nav.discover')}
          </DropdownMenuItem>
        )}
        <DropdownMenuItem onSelect={() => navigate('/app/notifications')}>
          <Bell aria-hidden="true" />
          {t('notifications.title')}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => navigate('/app/settings')}>
          <Settings aria-hidden="true" />
          {t('nav.settings')}
        </DropdownMenuItem>
        {config.features.admin && profile?.system_role === 'ADMIN' && (
          <DropdownMenuItem onSelect={() => navigate('/admin')}>
            <ShieldCheck aria-hidden="true" />
            {t('admin.nav')}
          </DropdownMenuItem>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuLabel>{t('language.label')}</DropdownMenuLabel>
        <DropdownMenuRadioGroup
          value={i18n.language}
          onValueChange={(value) => setLanguage(value as Language)}
        >
          {LANGUAGES.map((language) => (
            <DropdownMenuRadioItem key={language} value={language}>
              {t(`language.${language}`)}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
        <DropdownMenuItem
          onSelect={(event) => {
            event.preventDefault();
            setTheme(theme === 'dark' ? 'light' : 'dark');
          }}
        >
          {theme === 'dark' ? <Sun aria-hidden="true" /> : <Moon aria-hidden="true" />}
          {t(theme === 'dark' ? 'theme.light' : 'theme.dark')}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onSelect={() => {
            void logout().then(() => navigate('/', { replace: true }));
          }}
        >
          <LogOut aria-hidden="true" />
          {t('nav.logout')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
