import { expect } from 'chai';
import { describeSaveError, PRIVATE_BROWSING_HINT, INDEXED_DB_BLOCKED_HINT } from './save_error_message.js';

describe('describeSaveError', () => {
  it('explains IndexedDB access denied in Chrome', () => {
    const err = new Error("Failed to execute 'open' on 'IDBFactory': access to the Indexed Database API is denied in this context.");
    err.name = 'SecurityError';
    expect(describeSaveError(err)).to.equal(INDEXED_DB_BLOCKED_HINT);
  });

  it('explains a missing indexedDB global', () => {
    expect(describeSaveError(new ReferenceError('indexedDB is not defined'))).to.equal(INDEXED_DB_BLOCKED_HINT);
  });

  it('keeps the Firefox private browsing hint', () => {
    const err = new Error('A mutation operation was attempted on a database that did not allow mutations.');
    expect(describeSaveError(err)).to.equal(PRIVATE_BROWSING_HINT);
  });

  it('keeps configuration parse errors as they are', () => {
    const err = new Error('Invalid parameter definition');
    err.line = 12;
    expect(describeSaveError(err)).to.equal('Invalid parameter definition');
  });

  it('keeps other errors as they are', () => {
    expect(describeSaveError(new Error('QUOTA_BYTES_PER_ITEM quota exceeded'))).to.equal('QUOTA_BYTES_PER_ITEM quota exceeded');
  });
});
