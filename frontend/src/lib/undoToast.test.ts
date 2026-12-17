import { afterEach, describe, expect, it, vi } from 'vitest';
import { subscribeToasts, undoToast, type ToastItem } from './toast';

describe('geri alınabilir silme', () => {
  afterEach(() => vi.useRealTimers());

  it('süre dolunca işlem uygulanır', () => {
    vi.useFakeTimers();
    const commit = vi.fn();
    const undo = vi.fn();
    undoToast('silindi', { commit, undo, ms: 5000 });
    vi.advanceTimersByTime(4999);
    expect(commit).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(commit).toHaveBeenCalledTimes(1);
    expect(undo).not.toHaveBeenCalled();
  });

  it('"Geri al" basılırsa işlem hiç uygulanmaz', () => {
    vi.useFakeTimers();
    const commit = vi.fn();
    const undo = vi.fn();
    let items: ToastItem[] = [];
    const off = subscribeToasts((x) => (items = x));
    undoToast('kalem kaldırıldı', { commit, undo });
    const t = items.find((i) => i.message === 'kalem kaldırıldı');
    expect(t?.action?.label).toBe('Geri al');
    expect(t?.duration).toBe(5000);
    t?.action?.run();
    vi.advanceTimersByTime(10000);
    expect(undo).toHaveBeenCalledTimes(1);
    expect(commit).not.toHaveBeenCalled();
    expect(items.find((i) => i.message === 'kalem kaldırıldı')).toBeUndefined();
    off();
  });
});
