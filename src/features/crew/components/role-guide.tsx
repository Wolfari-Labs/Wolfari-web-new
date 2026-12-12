import { useTranslation } from 'react-i18next';
import { ChevronDown, Crown, type LucideIcon } from 'lucide-react';
import { PencilLine, UserRound, Wallet } from '@/components/brand/icons';
import { cn } from '@/lib/utils';

export type CrewRole = 'owner' | 'holder' | 'editor' | 'member';

const ROLES: { id: CrewRole; icon: LucideIcon; tone: string }[] = [
  { id: 'owner', icon: Crown, tone: 'bg-sun-soft text-sun-soft-foreground' },
  { id: 'holder', icon: Wallet, tone: 'bg-success-soft text-success' },
  { id: 'editor', icon: PencilLine, tone: 'bg-primary-soft text-primary-soft-foreground' },
  { id: 'member', icon: UserRound, tone: 'bg-surface-muted text-muted-foreground' },
];

/**
 * What each role on a trip may do, as the server enforces it. The roles the reader holds are
 * marked and open; the others fold away.
 */
export function RoleGuide({ mine }: { mine: CrewRole[] }) {
  const { t } = useTranslation();
  return (
    <section
      aria-labelledby="crew-roles-title"
      className="rounded-[22px] border border-border bg-surface p-5"
    >
      <h2 id="crew-roles-title" className="text-[15px] font-bold text-ink">
        {t('crewRoles.title')}
      </h2>
      <p className="mt-1 text-xs text-muted-foreground">{t('crewRoles.intro')}</p>
      <ul className="mt-3 grid gap-2">
        {ROLES.map((role) => {
          const yours = mine.includes(role.id);
          const abilities = t(`crewRoles.roles.${role.id}.can`, { returnObjects: true });
          return (
            <li key={role.id}>
              <details
                open={yours}
                className={cn(
                  'group rounded-2xl border border-border',
                  yours && 'border-primary/40 bg-primary-soft/30',
                )}
              >
                <summary className="flex cursor-pointer list-none items-center gap-3 px-3.5 py-3 [&::-webkit-details-marker]:hidden">
                  <span
                    className={cn('grid size-8 shrink-0 place-items-center rounded-xl', role.tone)}
                  >
                    <role.icon className="size-4" aria-hidden="true" />
                  </span>
                  <span className="grid min-w-0 flex-1">
                    <span className="flex items-center gap-1.5 text-sm font-bold text-ink">
                      {t(`crewRoles.roles.${role.id}.name`)}
                      {yours && (
                        <span className="rounded-full bg-info-soft px-2 py-0.5 text-[11px] font-bold text-info">
                          {t('crewRoles.yours')}
                        </span>
                      )}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {t(`crewRoles.roles.${role.id}.summary`)}
                    </span>
                  </span>
                  <ChevronDown
                    className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180"
                    aria-hidden="true"
                  />
                </summary>
                <ul className="grid list-disc gap-1 pr-4 pb-3.5 pl-[3.75rem] text-xs text-ink marker:text-muted-foreground">
                  {(Array.isArray(abilities) ? abilities : []).map((line: string) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              </details>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
