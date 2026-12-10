import {
  useCallback,
  useEffect,
  useRef,
  type DragEvent,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  type UIEvent,
  type WheelEvent,
} from 'react';

interface Geometry {
  step: number;
  cardWidth: number;
  cycle: number;
  viewportWidth: number;
}

interface Motion {
  position: number;
  target: number;
  velocity: number;
  lastTime: number;
  frame: number | null;
}

interface Drag {
  pointerId: number;
  startX: number;
  lastX: number;
  position: number;
  frame: number | null;
  moved: boolean;
  cursor: string;
  userSelect: string;
}

const reducedMotion = () =>
  window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

function middlePosition(left: number, cycle: number) {
  return cycle + ((((left - cycle) % cycle) + cycle) % cycle);
}

function setMoving(viewport: HTMLElement, moving: boolean) {
  if (moving) viewport.dataset.moving = 'true';
  else delete viewport.dataset.moving;
}

/** The caller renders three identical cycles as direct children of the native scroller. */
export function useLoopingOutfitCarousel(itemCount: number) {
  const viewportRef = useRef<HTMLElement>(null);
  const geometry = useRef<Geometry | null>(null);
  const phase = useRef<number | null>(null);
  const drag = useRef<Drag | null>(null);
  const motion = useRef<Motion | null>(null);
  const programmaticLeft = useRef<number | null>(null);
  const settleTimer = useRef<number | null>(null);
  const suppressClick = useRef(false);
  const clickTimer = useRef<number | null>(null);

  const stopAnimation = useCallback(() => {
    const current = motion.current;
    if (current && current.frame !== null) window.cancelAnimationFrame(current.frame);
    motion.current = null;
  }, []);

  const clearSettleTimer = useCallback(() => {
    if (settleTimer.current !== null) window.clearTimeout(settleTimer.current);
    settleTimer.current = null;
  }, []);

  const writePosition = useCallback((viewport: HTMLElement, position: number) => {
    const current = geometry.current;
    if (!current) return;
    const left = middlePosition(position, current.cycle);
    viewport.scrollLeft = left;
    programmaticLeft.current = viewport.scrollLeft;
    phase.current = (left - current.cycle) / current.step;
  }, []);

  const settleNativeScroll = useCallback(() => {
    clearSettleTimer();
    settleTimer.current = window.setTimeout(() => {
      settleTimer.current = null;
      const viewport = viewportRef.current;
      if (!viewport || motion.current || drag.current) return;
      const current = geometry.current;
      if (current) {
        const left = middlePosition(viewport.scrollLeft, current.cycle);
        if (Math.abs(left - viewport.scrollLeft) > 0.5) writePosition(viewport, left);
      }
      setMoving(viewport, false);
    }, 140);
  }, [clearSettleTimer, writePosition]);

  const animate = useCallback(
    function animateFrame(time: number) {
      const viewport = viewportRef.current;
      const current = motion.current;
      if (!viewport || !current) return;
      const elapsed = Math.min(0.064, Math.max(0, (time - current.lastTime) / 1000));
      current.lastTime = time;

      // The closed-form critically damped spring retains velocity when another arrow is pressed.
      const frequency = 20;
      const offset = current.position - current.target;
      const rate = current.velocity + frequency * offset;
      const decay = Math.exp(-frequency * elapsed);
      current.position = current.target + (offset + rate * elapsed) * decay;
      current.velocity = (current.velocity - frequency * rate * elapsed) * decay;
      writePosition(viewport, current.position);

      if (Math.abs(current.target - current.position) < 0.25 && Math.abs(current.velocity) < 4) {
        writePosition(viewport, current.target);
        motion.current = null;
        setMoving(viewport, false);
        return;
      }
      current.frame = window.requestAnimationFrame(animateFrame);
    },
    [writePosition],
  );

  const releaseDrag = useCallback((viewport: HTMLElement) => {
    const current = drag.current;
    if (!current) return;
    if (current.frame !== null) window.cancelAnimationFrame(current.frame);
    viewport.style.cursor = current.cursor;
    viewport.style.userSelect = current.userSelect;
    if (viewport.hasPointerCapture?.(current.pointerId))
      viewport.releasePointerCapture?.(current.pointerId);
    drag.current = null;
  }, []);

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport || itemCount < 1) return;
    const scrollBehavior = viewport.style.scrollBehavior;
    viewport.style.scrollBehavior = 'auto';

    const measure = () => {
      const first = viewport.children[0] as HTMLElement | undefined;
      const second = viewport.children[1] as HTMLElement | undefined;
      if (!first || !second) return;
      const firstBounds = first.getBoundingClientRect();
      const step = Math.abs(second.getBoundingClientRect().left - firstBounds.left);
      const cardWidth = firstBounds.width;
      if (!step || !cardWidth) return;
      const cycle = step * itemCount;
      const viewportWidth = viewport.clientWidth;
      const previous = geometry.current;
      if (
        previous &&
        Math.abs(previous.step - step) < 0.01 &&
        Math.abs(previous.cardWidth - cardWidth) < 0.01 &&
        Math.abs(previous.cycle - cycle) < 0.01 &&
        previous.viewportWidth === viewportWidth
      )
        return;
      const position = phase.current ?? cardWidth / (3 * step);
      stopAnimation();
      clearSettleTimer();
      releaseDrag(viewport);
      geometry.current = { step, cardWidth, cycle, viewportWidth };
      const left = middlePosition(cycle + position * step, cycle);
      writePosition(viewport, left);
      setMoving(viewport, false);
    };

    measure();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    observer?.observe(viewport);
    window.addEventListener('resize', measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', measure);
      stopAnimation();
      clearSettleTimer();
      releaseDrag(viewport);
      if (clickTimer.current !== null) window.clearTimeout(clickTimer.current);
      clickTimer.current = null;
      geometry.current = null;
      phase.current = null;
      programmaticLeft.current = null;
      suppressClick.current = false;
      viewport.style.scrollBehavior = scrollBehavior;
      setMoving(viewport, false);
    };
  }, [clearSettleTimer, itemCount, releaseDrag, stopAnimation, writePosition]);

  const onScroll = useCallback(
    (event: UIEvent<HTMLElement>) => {
      const viewport = event.currentTarget;
      const current = geometry.current;
      if (!current) return;
      const left = viewport.scrollLeft;
      phase.current = (middlePosition(left, current.cycle) - current.cycle) / current.step;
      if (motion.current || drag.current?.moved) return;
      if (programmaticLeft.current !== null && Math.abs(left - programmaticLeft.current) < 0.5) {
        programmaticLeft.current = null;
        return;
      }
      programmaticLeft.current = null;
      setMoving(viewport, true);
      // Let native touch momentum and wheel scrolling finish before rebasing to an identical copy.
      settleNativeScroll();
    },
    [settleNativeScroll],
  );

  const scrollCard = useCallback(
    (direction: -1 | 1) => {
      const viewport = viewportRef.current;
      const current = geometry.current;
      if (!viewport || !current) return;
      clearSettleTimer();
      releaseDrag(viewport);
      const target = (motion.current?.target ?? viewport.scrollLeft) + direction * current.step;
      if (reducedMotion()) {
        stopAnimation();
        writePosition(viewport, target);
        setMoving(viewport, false);
        return;
      }
      setMoving(viewport, true);
      if (motion.current) {
        motion.current.target = target;
        return;
      }
      motion.current = {
        position: viewport.scrollLeft,
        target,
        velocity: 0,
        lastTime: performance.now(),
        frame: window.requestAnimationFrame(animate),
      };
    },
    [animate, clearSettleTimer, releaseDrag, stopAnimation, writePosition],
  );
  const scrollPrevious = useCallback(() => scrollCard(-1), [scrollCard]);
  const scrollNext = useCallback(() => scrollCard(1), [scrollCard]);

  const onPointerDown = useCallback(
    (event: PointerEvent<HTMLElement>) => {
      stopAnimation();
      clearSettleTimer();
      setMoving(event.currentTarget, false);
      if (event.pointerType === 'touch' || event.button !== 0 || drag.current) return;
      if (clickTimer.current !== null) window.clearTimeout(clickTimer.current);
      clickTimer.current = null;
      suppressClick.current = false;
      drag.current = {
        pointerId: event.pointerId,
        startX: event.clientX,
        lastX: event.clientX,
        position: event.currentTarget.scrollLeft,
        frame: null,
        moved: false,
        cursor: event.currentTarget.style.cursor,
        userSelect: event.currentTarget.style.userSelect,
      };
    },
    [clearSettleTimer, stopAnimation],
  );

  const onPointerMove = useCallback(
    (event: PointerEvent<HTMLElement>) => {
      const currentDrag = drag.current;
      if (!currentDrag || !geometry.current || currentDrag.pointerId !== event.pointerId) return;
      if (!currentDrag.moved && Math.abs(event.clientX - currentDrag.startX) < 6) return;
      const viewport = event.currentTarget;
      if (!currentDrag.moved) {
        currentDrag.moved = true;
        suppressClick.current = true;
        viewport.setPointerCapture?.(event.pointerId);
        viewport.style.cursor = 'grabbing';
        viewport.style.userSelect = 'none';
        setMoving(viewport, true);
      }
      event.preventDefault();
      currentDrag.position -= event.clientX - currentDrag.lastX;
      currentDrag.lastX = event.clientX;
      if (currentDrag.frame === null)
        currentDrag.frame = window.requestAnimationFrame(() => {
          if (drag.current !== currentDrag) return;
          currentDrag.frame = null;
          writePosition(viewport, currentDrag.position);
        });
    },
    [writePosition],
  );

  const finishPointer = useCallback(
    (event: PointerEvent<HTMLElement>) => {
      const currentDrag = drag.current;
      if (!currentDrag || currentDrag.pointerId !== event.pointerId) return;
      const viewport = event.currentTarget;
      if (currentDrag.moved) writePosition(viewport, currentDrag.position);
      releaseDrag(viewport);
      if (currentDrag.moved) {
        settleNativeScroll();
        // The native click following pointerup must not open the outfit after a drag.
        clickTimer.current = window.setTimeout(() => {
          suppressClick.current = false;
          clickTimer.current = null;
        }, 0);
      }
    },
    [releaseDrag, settleNativeScroll, writePosition],
  );

  const onWheel = useCallback(
    (event: WheelEvent<HTMLElement>) => {
      stopAnimation();
      programmaticLeft.current = null;
      setMoving(event.currentTarget, true);
      settleNativeScroll();
    },
    [settleNativeScroll, stopAnimation],
  );

  const onClickCapture = useCallback((event: MouseEvent<HTMLElement>) => {
    if (!suppressClick.current) return;
    event.preventDefault();
    event.stopPropagation();
    suppressClick.current = false;
  }, []);
  const onPointerLeave = useCallback(
    (event: PointerEvent<HTMLElement>) => {
      if (drag.current && !drag.current.moved) finishPointer(event);
    },
    [finishPointer],
  );

  const onKeyDown = useCallback(
    (event: KeyboardEvent<HTMLElement>) => {
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const target = event.target;
      if (
        target instanceof HTMLElement &&
        target.closest('input, textarea, select, [contenteditable="true"]')
      )
        return;
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      event.preventDefault();
      scrollCard(event.key === 'ArrowLeft' ? -1 : 1);
    },
    [scrollCard],
  );
  const onDragStart = useCallback((event: DragEvent<HTMLElement>) => event.preventDefault(), []);

  return {
    viewportRef,
    scrollPrevious,
    scrollNext,
    onScroll,
    onWheel,
    onPointerDown,
    onPointerMove,
    onPointerUp: finishPointer,
    onPointerCancel: finishPointer,
    onPointerLeave,
    onClickCapture,
    onKeyDown,
    onDragStart,
  };
}
