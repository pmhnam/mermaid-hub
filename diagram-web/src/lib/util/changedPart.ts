export interface ChangedPart {
  /** End of the replaced part, in the old text. */
  end: number;
  /** How many characters stay as they are. */
  kept: number;
  start: number;
  text: string;
}

/**
 * The one stretch of `before` to replace to get `after`; everything around it is the same.
 * Both have to end their lines with a single character.
 */
export const changedPart = (before: string, after: string): ChangedPart => {
  const shortest = Math.min(before.length, after.length);
  let start = 0;
  while (start < shortest && before[start] === after[start]) start += 1;
  let tail = 0;
  while (
    tail < shortest - start &&
    before[before.length - 1 - tail] === after[after.length - 1 - tail]
  )
    tail += 1;
  return {
    end: before.length - tail,
    kept: start + tail,
    start,
    text: after.slice(start, after.length - tail)
  };
};
