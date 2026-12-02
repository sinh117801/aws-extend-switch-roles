// Firefox private browsing: IndexedDB opens but refuses writes.
const PRIVATE_BROWSING_MESSAGE = 'A mutation operation was attempted on a database that did not allow mutations.';

// Text browsers use when IndexedDB is blocked or missing, e.g.
// Chrome: "Failed to execute 'open' on 'IDBFactory': access to the Indexed Database API is denied in this context."
const INDEXED_DB_BLOCKED_PATTERN = /IDBFactory|Indexed ?Database|IndexedDB|indexedDB is not defined/i;

export const PRIVATE_BROWSING_HINT = 'Configuration cannot be saved while using Private Browsing.';
export const INDEXED_DB_BLOCKED_HINT =
  'Configuration cannot be saved because the browser blocks storage for this extension here. ' +
  'This can happen in a private window or when site data is turned off. ' +
  'Try a normal window or allow site data, then save again.';

/**
 * Returns the message to show when saving the configuration fails.
 * Storage errors become a readable hint; parse errors keep their own message.
 */
export function describeSaveError(err) {
  const message = (err && err.message) || String(err);
  if (err && typeof err.line === 'number') return message;
  if (message === PRIVATE_BROWSING_MESSAGE) return PRIVATE_BROWSING_HINT;
  if (INDEXED_DB_BLOCKED_PATTERN.test(message)) return INDEXED_DB_BLOCKED_HINT;
  return message;
}
