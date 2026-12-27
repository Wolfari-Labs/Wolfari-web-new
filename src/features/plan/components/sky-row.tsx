import { type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, GripVertical, Navigation, Pencil, Trash2 } from 'lucide-react';
import { AlertTriangle } from '@/components/brand/icons';
import { clockOf } from '@/lib/clock';
import { cn } from '@/lib/utils';
import type { Stop } from '../itinerary-model';
import type { Activity } from '../plan-repository';
import type { Visit } from '../schedule-model';
import { activityArt, type SkyLook } from '../sky-model';
import styles from './day-view.module.css';
import { ActivityArt, SkyArt } from './sky-art';

/** Walking or driving there is the maps app's job: opens it with the place as the destination. */
const directionsTo = (stop: Stop) =>
  stop.coordinate
    ? `https://www.google.com/maps/dir/?api=1&destination=${stop.coordinate.latitude},${stop.coordinate.longitude}`
    : null;

export interface RowHandlers {
  grab: (event: PointerEvent, id: string, byHandle: boolean) => void;
  keys: (event: KeyboardEvent, id: string) => void;
}

/** The dotted handle: drag it, or use the arrow keys on it. */
export function Grip({
  activity,
  handlers,
  instructions,
}: {
  activity: Activity;
  handlers: RowHandlers;
  /** Id of the text that explains the arrow keys. */
  instructions: string;
}) {
  const { t } = useTranslation();
  return (
    <button
      type="button"
      data-grip={activity.id}
      title={t('dayView.row.tip')}
      aria-label={t('dayView.row.handle', { title: activity.title })}
      aria-describedby={instructions}
      onPointerDown={(event) => handlers.grab(event, activity.id, true)}
      onKeyDown={(event) => handlers.keys(event, activity.id)}
      className={styles.grip}
    >
      <GripVertical className="size-[18px]" aria-hidden="true" />
    </button>
  );
}

/** Open the maps app for a place; nothing when the place has no coordinates. */
export function Directions({ stop, className }: { stop: Stop; className?: string }) {
  const { t } = useTranslation();
  const href = directionsTo(stop);
  return href ? (
    <a href={href} target="_blank" rel="noreferrer" className={className}>
      <Navigation className="size-[18px]" aria-hidden="true" />
      {t('dayView.row.directions')}
    </a>
  ) : null;
}

export interface RowDone {
  checked: boolean;
  disabled: boolean;
  onChange: () => void;
}

/** One activity: its hours on the ribbon of sky, what and where, and the rest behind a click. */
export function SkyRow({
  activity,
  visit,
  look,
  leg,
  number,
  stop,
  noDay = false,
  phase,
  moved,
  late,
  warnings,
  open,
  near,
  done,
  handlers,
  instructions,
  onToggle,
  onNear,
  onEdit,
  onDelete,
  dresscode,
}: {
  activity: Activity;
  visit: Visit;
  look: SkyLook | undefined;
  /** The journey here from the activity above. */
  leg?: ReactNode;
  /** Its number on the map, when the map is shown. */
  number?: number;
  stop: Stop | undefined;
  /** It has no day yet, so it cannot promise "any time" of one. */
  noDay?: boolean;
  /** Being dragged: the empty slot it would take, or its old place left behind. */
  phase?: 'slot' | 'ghost';
  /** The drag in progress gives it another time. */
  moved: boolean;
  /** Its time does not fit the activity before it. */
  late: boolean;
  /** Schedule conflicts that name this activity, already worded. */
  warnings: string[];
  open: boolean;
  /** Its pin is picked on the map. */
  near: boolean;
  done: RowDone;
  /** Only for editors: what the handle does. */
  handlers: RowHandlers | null;
  instructions: string;
  onToggle: () => void;
  onNear: (locationId: string | null) => void;
  onEdit: () => void;
  onDelete: () => void;
  dresscode?: ReactNode;
}) {
  const { t } = useTranslation();
  const { start, length } = visit;
  const href = stop && directionsTo(stop);
  const point = () => stop && onNear(stop.location.id);
  const leave = () => onNear(null);
  return (
    <li
      id={`activity-${activity.id}`}
      data-row={activity.id}
      data-near={near ? '' : undefined}
      tabIndex={-1}
      className={cn(
        styles.item,
        leg && styles.far,
        open && styles.open,
        done.checked && styles.done,
        phase && styles[phase],
      )}
    >
      <span className={styles.sky} style={{ background: look?.sky }} aria-hidden="true">
        <SkyArt decoration={look?.decoration ?? null} />
      </span>
      {leg && (
        <>
          <span
            className={styles.journey}
            style={{ background: look?.journey ?? undefined }}
            aria-hidden="true"
          />
          {leg}
        </>
      )}
      <div className={styles.body}>
        <div className={styles.line} onPointerEnter={point} onPointerLeave={leave}>
          {handlers && <Grip activity={activity} handlers={handlers} instructions={instructions} />}
          <button
            type="button"
            data-face=""
            aria-expanded={open}
            onClick={onToggle}
            onFocus={point}
            onBlur={leave}
            onPointerDown={(event) => handlers?.grab(event, activity.id, false)}
            className={cn(styles.main, handlers && styles.hasQuick)}
          >
            <span className={styles.when}>
              <span
                className={styles.start}
                data-free={start === null ? '' : undefined}
                data-late={late && !moved ? '' : undefined}
                data-moved={moved ? '' : undefined}
              >
                {start !== null
                  ? clockOf(start)
                  : t(noDay ? 'dayView.list.noDay' : 'dayView.list.free')}
              </span>
              {start !== null && (
                <span>
                  <span className="sr-only">{t('dayView.list.until')} </span>
                  {clockOf(start + length)}
                </span>
              )}
            </span>
            <span className={styles.what}>
              <span className={styles.title}>
                {done.checked && (
                  <Check
                    className="mr-1.5 inline size-4 align-[-2px] text-success"
                    strokeWidth={3}
                    aria-label={t('dayView.row.done')}
                  />
                )}
                {activity.title}
              </span>
              {stop && (
                <span className={styles.place}>
                  {number !== undefined && (
                    <span className="mr-1.5 inline-grid size-[18px] place-items-center rounded-full bg-primary align-[1px] text-[11px] leading-none font-bold text-primary-foreground">
                      {number}
                    </span>
                  )}
                  {stop.location.name}
                </span>
              )}
              {!open && warnings.length > 0 && (
                <span className="sr-only">{warnings.join('. ')}</span>
              )}
            </span>
            <ActivityArt name={activityArt(activity)} className={styles.art} />
          </button>
          {handlers && !open && (
            <div className={styles.quick} aria-hidden="true">
              {href && (
                <a
                  href={href}
                  target="_blank"
                  rel="noreferrer"
                  tabIndex={-1}
                  title={t('dayView.row.directions')}
                >
                  <Navigation className="size-[18px]" />
                </a>
              )}
              <button type="button" tabIndex={-1} title={t('dayView.row.edit')} onClick={onEdit}>
                <Pencil className="size-[18px]" />
              </button>
            </div>
          )}
        </div>
        {open && (
          <div className={styles.more}>
            {activity.description && (
              <p className="break-words whitespace-pre-line text-ink">{activity.description}</p>
            )}
            {warnings.map((warning) => (
              <p key={warning} className="flex items-start gap-2 font-medium text-warning">
                <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                <span>{warning}</span>
              </p>
            ))}
            {dresscode}
            <div className={styles.actions}>
              <button
                type="button"
                role="checkbox"
                aria-checked={done.checked}
                aria-label={t('itinerary.days.complete', { title: activity.title })}
                disabled={done.disabled}
                onClick={done.onChange}
                className={styles.action}
              >
                <span
                  className={cn(
                    'grid size-5 place-items-center rounded-full border-2 transition-colors',
                    done.checked
                      ? 'border-success bg-success text-white'
                      : 'border-muted-foreground/60',
                  )}
                >
                  {done.checked && <Check className="size-3" strokeWidth={3} aria-hidden="true" />}
                </span>
                {t('dayView.row.done')}
              </button>
              {stop && <Directions stop={stop} className={styles.action} />}
              {handlers && (
                <>
                  <button
                    type="button"
                    aria-label={t('planTools.edit.open', { title: activity.title })}
                    onClick={onEdit}
                    className={styles.action}
                  >
                    <Pencil className="size-[18px]" aria-hidden="true" />
                    {t('dayView.row.edit')}
                  </button>
                  <button
                    type="button"
                    aria-label={t('itinerary.days.delete', { title: activity.title })}
                    onClick={onDelete}
                    className={cn(styles.action, 'text-danger!')}
                  >
                    <Trash2 className="size-[18px]" aria-hidden="true" />
                    {t('dayView.row.remove')}
                  </button>
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </li>
  );
}
