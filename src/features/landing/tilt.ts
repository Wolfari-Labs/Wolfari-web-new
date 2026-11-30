/**
 * Postcard look for photo cards: a white frame and a slight tilt that alternates left and right,
 * straightening and lifting on hover (or when the card's group is hovered).
 */
export const FRAME = 'border-white shadow-pop transition-[rotate,translate] duration-300';
export const STRAIGHTEN = 'hover:-translate-y-1 hover:rotate-0';
export const STRAIGHTEN_IN_GROUP = 'group-hover:-translate-y-1 group-hover:rotate-0';

export function tilt(index: number) {
  return index % 2 ? 'rotate-[1.5deg]' : '-rotate-[1.5deg]';
}
