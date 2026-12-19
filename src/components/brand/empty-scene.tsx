import { useId } from 'react';
import { cn } from '@/lib/utils';
import { SCENE_CLIP, SCENE_HEIGHT, SCENE_WIDTH, sceneLayers, type SceneName } from './empty-scenes';

export type { SceneName };

/**
 * Empty-state art drawn from the logo. Decorative: the title next to it carries the meaning.
 * `size` is the width in pixels; `--scene-gap` is the colour behind the art (surface by default).
 */
export function EmptyScene({
  name,
  size = 168,
  className,
}: {
  name: SceneName;
  size?: number;
  className?: string;
}) {
  const id = `scene-${useId()}`;
  const paint = (svg: string) =>
    svg
      .replaceAll('{gap}', 'var(--scene-gap)')
      .replaceAll('{sky}', 'var(--scene-sky)')
      .replaceAll('{id}', id);
  return (
    <svg
      viewBox={`0 0 ${SCENE_WIDTH} ${SCENE_HEIGHT}`}
      width={size}
      height={Math.round((size * SCENE_HEIGHT) / SCENE_WIDTH)}
      className={cn('empty-scene h-auto max-w-full shrink-0', className)}
      data-scene={name}
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <clipPath id={id}>
          <circle r={SCENE_CLIP.r} />
        </clipPath>
      </defs>
      {sceneLayers(name).map((layer, index) => (
        <g
          key={index}
          className={layer.motion && `scene-${layer.motion}`}
          style={
            layer.pivot && {
              transformOrigin: layer.pivot.map((value) => `${value}px`).join(' '),
              animationDelay: `${layer.delay ?? 0}ms`,
            }
          }
          // Static markup from the bundled scenes, never user input.
          dangerouslySetInnerHTML={{ __html: paint(layer.svg) }}
        />
      ))}
    </svg>
  );
}
