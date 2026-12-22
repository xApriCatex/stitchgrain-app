// Shared between the phone (pro.native.ts) and the browser preview (pro.ts). Copied from Plainbill's unlock-common.ts.
export const SKU = 'stitchgrain.pro';

export type ProState = {
  /** 'waiting': an Ask to Buy request is with the family organiser. It never unlocks anything until Apple says it was bought. */
  status: 'checking' | 'free' | 'waiting' | 'owned';
  /** The local price from the App Store. Null until it answers: no price is ever made up. */
  price: string | null;
  /** 'failed' when the App Store could not be reached or did not offer the product. */
  product: 'loading' | 'ready' | 'failed';
  busy: boolean;
  error: string | null;
};

export type RestoreResult = 'restored' | 'none' | 'failed';

/** What Pro adds, in the words the paywall and every "needs Pro" message use. */
export const PRO_FEATURES = [
  'As many patterns as you like, kept side by side',
  'The whole chart as a PDF to print, with symbols, page numbers and a thread list',
] as const;

/** What stays free for everyone, said on the Pro screen. */
export const FREE_FOREVER = [
  'Turning photos into charts, as often as you like, and keeping one pattern at a time',
  'Stitching from the screen: symbols, marking stitches done, swapping threads, the shopping list',
  'Backup to a file and restore, for a new phone',
  'No ads and no account, ever',
] as const;

export const CHANGED = 'This pattern was changed while its PDF was being made. Make the PDF again.';
export const NEEDS_PRO = {
  more: 'Stitchgrain keeps one pattern for free. Stitchgrain Pro keeps as many as you like; or delete the one you have to make room.',
  pdf: 'The printable PDF is part of Stitchgrain Pro. Stitching from the screen stays free.',
} as const;

export const NO_STORE = "Couldn't reach the App Store. Check your connection and try again.";
/** Rule 43ht: said for every failure that isn't the connection, never Apple's raw text. */
export const BUY_FAILED = "The purchase didn't go through. Try again in a moment. If you have already paid, tap Restore purchase.";
/** Rule 42a: a copy of the app without the App Store part never unlocks; it says so instead. */
export const STORE_MISSING = "This copy of Stitchgrain can't reach the App Store, so Pro can't be bought or checked here. Everything free still works.";
export const CHECK_FAILED = "Couldn't check your Pro purchase on this phone just now. If you bought Pro, tap Restore purchase.";
export const WAITING = 'Waiting for approval. Pro unlocks as soon as the purchase is approved. If it was declined, tap Restore purchase, then you can ask again.';
