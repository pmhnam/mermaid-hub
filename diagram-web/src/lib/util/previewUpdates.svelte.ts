/**
 * Whether the drawing follows the code while it is being written. Kept for as long as the page is
 * open: a drawing that silently stays behind the next day would look broken.
 */
let auto = $state(true);
let pending = $state(false);
let requested = $state(0);

export const previewUpdates = {
  get auto(): boolean {
    return auto;
  },
  set auto(next: boolean) {
    auto = next;
  },
  /** The code is ahead of the drawing. */
  get pending(): boolean {
    return pending;
  },
  set pending(next: boolean) {
    pending = next;
  },
  /** Counts the times the drawing was asked to catch up. */
  get requested(): number {
    return requested;
  },
  reset(): void {
    auto = true;
    pending = false;
  },
  update(): void {
    requested += 1;
  }
};
