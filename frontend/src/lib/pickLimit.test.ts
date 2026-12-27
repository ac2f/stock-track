import { describe, expect, it } from 'vitest';
import { pickLimitNote } from './pickLimit';

describe('pickLimitNote', () => {
  it('liste kısaltıldıysa söyler, tamsa susar', () => {
    expect(pickLimitNote(100, 634)).toContain('634 kalemden ilk 100');
    expect(pickLimitNote(100, 100)).toBeUndefined();
    expect(pickLimitNote(0, undefined)).toBeUndefined();
  });
});
