// <alloy-tabs>'s keys, pure.

/** The index of the tab a key goes to from tab `at` of `total`, round at the ends; null for a key that is not the tabs'. */
export function tabAt(key: string, at: number, total: number, rtl: boolean): number | null {
  if (!total) return null;
  if (key === 'Home') return 0;
  if (key === 'End') return total - 1;
  if (key !== 'ArrowLeft' && key !== 'ArrowRight') return null;
  return (at + ((key === 'ArrowRight') === rtl ? -1 : 1) + total) % total;
}
