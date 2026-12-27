import { useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronDown, Languages, Sun } from 'lucide-react';
import { Moon } from '@/components/brand/icons';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { LANGUAGES, setLanguage, type Language } from '@/i18n';
import { sweep } from '@/lib/scene';

type Theme = 'light' | 'dark';
const THEME_KEY = 'wolfari.theme';
const themeListeners = new Set<() => void>();

function currentTheme(): Theme {
  return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
}
export function setTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // Not persisted (private mode); still applied for this tab.
  }
  themeListeners.forEach((listener) => listener());
}
/** Changes to light or dark, spreading from the button that was pressed. */
export function sweepTheme(theme: Theme, from: Element | null) {
  sweep(from, () => setTheme(theme));
}
export function useTheme(): Theme {
  return useSyncExternalStore(
    (listener) => {
      themeListeners.add(listener);
      return () => {
        themeListeners.delete(listener);
      };
    },
    currentTheme,
    () => 'light',
  );
}

export function ThemeToggle() {
  const { t } = useTranslation();
  const theme = useTheme();
  const next = theme === 'dark' ? 'light' : 'dark';
  return (
    <Button
      variant="ghost"
      size="icon"
      onClick={(event) => sweepTheme(next, event.currentTarget)}
      aria-label={t('theme.toggle')}
      title={t(next === 'dark' ? 'theme.dark' : 'theme.light')}
    >
      {theme === 'dark' ? <Sun aria-hidden="true" /> : <Moon aria-hidden="true" />}
    </Button>
  );
}

export function LanguageSwitcher({ showLabel = false }: { showLabel?: boolean }) {
  const { t, i18n } = useTranslation();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className={showLabel ? 'sm:w-auto sm:gap-1.5 sm:px-3 sm:text-xs' : undefined}
          aria-label={t('language.label')}
        >
          {showLabel ? (
            <>
              <Languages className="sm:hidden" aria-hidden="true" />
              <span className="hidden sm:inline">{i18n.language.toUpperCase()}</span>
              <ChevronDown className="hidden sm:block" aria-hidden="true" />
            </>
          ) : (
            <Languages aria-hidden="true" />
          )}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent>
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
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
