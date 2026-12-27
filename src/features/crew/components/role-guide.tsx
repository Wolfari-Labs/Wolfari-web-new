import { useTranslation } from 'react-i18next';
import { Check, ChevronDown, Crown, type LucideIcon } from 'lucide-react';
import { PencilLine, UserRound, Wallet } from '@/components/brand/icons';
import { cn } from '@/lib/utils';
import styles from './role-guide.module.css';

export type CrewRole = 'owner' | 'holder' | 'editor' | 'member';

const ROLES: { id: CrewRole; icon: LucideIcon; tone: string }[] = [
  { id: 'owner', icon: Crown, tone: 'text-sun-soft-foreground' },
  { id: 'holder', icon: Wallet, tone: 'text-success' },
  { id: 'editor', icon: PencilLine, tone: 'text-primary' },
  { id: 'member', icon: UserRound, tone: 'text-info' },
];

/**
 * What each role on a trip may do, as the server enforces it. All folded, one open at a time; the
 * roles the reader holds are marked.
 */
export function RoleGuide({ mine }: { mine: CrewRole[] }) {
  const { t } = useTranslation();
  return (
    <section
      aria-labelledby="crew-roles-title"
      className="rounded-[24px] border border-border bg-surface px-3 pt-5 pb-3"
    >
      <h3 id="crew-roles-title" className="px-2 pb-2 text-lg font-bold text-ink">
        {t('crewRoles.title')}
      </h3>
      <ul>
        {ROLES.map((role) => {
          const abilities = t(`crewRoles.roles.${role.id}.can`, { returnObjects: true });
          return (
            <li key={role.id}>
              <details name="crew-roles" className={cn('group', styles.fold)}>
                <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 rounded-[14px] px-2 py-1.5 transition-colors hover:bg-surface-muted focus-visible:ring-3 focus-visible:ring-ring/25 focus-visible:outline-none [&::-webkit-details-marker]:hidden">
                  <role.icon className={cn('size-5.5 shrink-0', role.tone)} aria-hidden="true" />
                  <span className="grid min-w-0 flex-1">
                    <span className="text-[15px] font-semibold text-ink">
                      {t(`crewRoles.roles.${role.id}.name`)}
                    </span>
                    <span className="text-[13px] text-muted-foreground">
                      {t(`crewRoles.roles.${role.id}.summary`)}
                    </span>
                  </span>
                  {mine.includes(role.id) && (
                    <span className="rounded-full bg-surface-muted px-2.5 py-1 text-[13px] font-semibold text-muted-foreground">
                      {t('crewRoles.yours')}
                    </span>
                  )}
                  <ChevronDown
                    className="size-4.5 shrink-0 text-muted-foreground transition-transform duration-300 group-open:rotate-180"
                    aria-hidden="true"
                  />
                </summary>
                <ul className="grid gap-2 pt-1 pr-2 pb-3 pl-2.5 text-sm">
                  {(Array.isArray(abilities) ? abilities : []).map((line: string) => (
                    <li key={line} className="flex gap-3">
                      <Check className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
                      {line}
                    </li>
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
