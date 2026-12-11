/** Next focusable index inside a dialog. A missing current index pulls focus back in. */
export function nextDialogFocusIndex(count: number, current: number, shift: boolean) {
  if (count <= 0) {
    return 0;
  }
  if (current < 0) {
    return shift ? count - 1 : 0;
  }
  if (shift) {
    return current <= 0 ? count - 1 : current - 1;
  }
  return current >= count - 1 ? 0 : current + 1;
}
