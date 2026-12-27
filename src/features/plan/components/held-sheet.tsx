import type { CSSProperties, RefObject } from 'react';
import { createPortal } from 'react-dom';
import type { ActivityArtName, SkyLook } from '../sky-model';
import styles from './day-view.module.css';
import type { Held } from './held-activity';
import { ActivityArt, SkyArt } from './sky-art';

/** The activity in the hand: the same row, lifted off the list, with the time it would get. */
export function HeldSheet({
  ref,
  held,
  title,
  time,
  until,
  look,
  art,
}: {
  ref: RefObject<HTMLDivElement | null>;
  held: Held;
  title: string;
  /** Its time where it would land now, already worded. */
  time: string;
  until: string | null;
  look: SkyLook | undefined;
  art: ActivityArtName;
}) {
  const { pose, width, height } = held;
  const sized = pose === 'row' || pose === 'card';
  const style: CSSProperties & Record<`--${string}`, string> = {
    width: sized ? width : 'max-content',
    maxWidth: sized ? undefined : 330,
    height: sized ? height : 44,
    // Same column sizes as a narrow list.
    ...(width <= 498 ? { '--ribbon': '80px', '--gap': '16px' } : {}),
  };
  return createPortal(
    <div ref={ref} data-pose={pose} className={styles.held} style={style} aria-hidden="true">
      <div className={styles.sheet}>
        {pose === 'row' ? (
          <>
            <span className={styles.heldSky} style={{ background: look?.sky }}>
              <SkyArt decoration={look?.decoration ?? null} />
            </span>
            <span className={styles.heldTime}>
              <span className={styles.start} data-free={until ? undefined : ''}>
                {time}
              </span>
              {until}
            </span>
            <span className={styles.heldTitle}>{title}</span>
            <ActivityArt name={art} className={styles.art} />
          </>
        ) : (
          <>
            <ActivityArt name={art} className={styles.art} />
            <span className={styles.heldTime}>{time}</span>
            <span className={styles.heldTitle}>{title}</span>
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}
