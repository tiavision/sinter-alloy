let calls = 0;

/** Stands for the request of a real page: waits a moment, and refuses every third file. */
export async function pretend(_name: string): Promise<void> {
  await new Promise((r) => setTimeout(r, 1200));
  if (++calls % 3 === 0) throw new Error('Refused, to show it');
}
