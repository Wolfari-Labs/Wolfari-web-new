import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertTriangle } from '@/components/brand/icons';
import { cn } from '@/lib/utils';
import type { Problem } from './problem';

/** One sentence about what went wrong, and what helps beside it. */
export function ProblemNote({
  problem,
  className,
  children,
}: {
  problem: Problem;
  className?: string;
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <div
      role="alert"
      className={cn(
        'flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl bg-warning-soft px-4 py-2.5 text-[15px] leading-6 text-ink',
        className,
      )}
    >
      <AlertTriangle className="size-5 shrink-0" aria-hidden="true" />
      <p className="min-w-0 flex-1 basis-48">
        {t(`planner.problem.${problem.text}`, {
          seconds: problem.seconds,
          why: problem.why && t(`planner.leftOut.${problem.why}`),
        })}
      </p>
      {children}
    </div>
  );
}
