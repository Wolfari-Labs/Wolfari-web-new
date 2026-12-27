/**
 * Until somebody moves the line, the list and the map each get half. On a smaller screen the list
 * keeps the width its rows need; on a very wide one the lines of text stop growing.
 */
const EVEN = 'min(60%, clamp(39.5rem, 50%, 54rem))';

/** The list's width as CSS, from its share of the room (0 to 1), or an even split without one. */
export const listWidth = (share: number | null) =>
  share === null ? EVEN : `${(share * 100).toFixed(2)}%`;
