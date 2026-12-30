import { describe, expect, it } from 'vitest';
import type { ShopAccess } from '../types';
import { shopGroups } from './ShopSwitcher';

const s = (id: string, relation?: ShopAccess['relation']) => ({ id, relation }) as ShopAccess;

describe('işletme listesi grupları', () => {
  it('kendi işletmeleri ile çalıştıkları ayrılır; boş grup yazılmaz', () => {
    expect(shopGroups([s('a', 'own'), s('b', 'member')]).map((g) => [g.title, g.items.length])).toEqual([
      ['İşletmelerim', 1],
      ['Çalıştığım işletmeler', 1],
    ]);
    expect(shopGroups([s('a', 'platform')])[0].title).toBe('Panelden girilen');
  });
  it('eski oturum bilgisinde ayrım yoksa çalıştığı sayılır', () => {
    expect(shopGroups([s('a')])[0].title).toBe('Çalıştığım işletmeler');
  });
});
