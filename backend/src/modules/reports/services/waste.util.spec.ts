import { replayCuts, splitCut, rankWaste, sumWaste } from './waste.util';

const cut = (id: string, day: number, widthMm: number, heightMm: number, plateId = 'p') => ({ id, plateId, at: new Date(Date.UTC(2026, 11, day)), widthMm, heightMm });

describe('fire hesabı', () => {
  it('1500×3050 tabakadan 1000×2000: 3 m² düşer, 1 m² fire', () => {
    const { removed } = replayCuts([{ id: 'p', widthMm: 1500, heightMm: 1050 }], [cut('a', 1, 0, 2000)]);
    expect(removed.get('a')).toBeCloseTo(3);
    expect(splitCut(3, 2, 0)).toEqual({ removedM2: 3, usedM2: 2, offcutM2: 0, wasteM2: 1 });
  });

  it('sonradan öteki yönde kesilen tabakada her kesim o anki kenarla ölçülür', () => {
    // 1500×3000 → boydan 1000 (1,5 m²) → enden 500 (1 m²) → boydan kalan 2000 (2 m²): tükendi.
    const cuts = [cut('c', 3, 0, 2000), cut('a', 1, 0, 1000), cut('b', 2, 500, 0)];
    const { removed, startM2 } = replayCuts([{ id: 'p', widthMm: 1000, heightMm: 0 }], cuts);
    expect(['a', 'b', 'c'].map((k) => removed.get(k))).toEqual([1.5, 1, 2]);
    expect(startM2.get('p')).toBeCloseTo(4.5);
  });

  it('kesilmemiş kalan parçanın ilk alanı bugünkü alanıdır', () => {
    expect(replayCuts([{ id: 'k', widthMm: 500, heightMm: 2000 }], []).startM2.get('k')).toBeCloseTo(1);
  });

  it('stoğa eklenen kalan parça fireden düşer, fire eksiye inmez', () => {
    expect(splitCut(3, 2, 0.4).wasteM2).toBeCloseTo(0.6);
    expect(splitCut(3, 2, 5)).toEqual({ removedM2: 3, usedM2: 2, offcutM2: 1, wasteM2: 0 });
    expect(splitCut(1, 2, 0)).toEqual({ removedM2: 1, usedM2: 1, offcutM2: 0, wasteM2: 0 });
  });

  it('ebadı yazılmamış işin firesi uydurulmaz', () => {
    expect(splitCut(4.5, null, 0).wasteM2).toBe(0);
  });
});

describe('sumWaste ve rankWaste: en çok fire verenler', () => {
  const kesim = (removedM2: number, usedM2: number, unitCost: number | null) => ({ removedM2, usedM2, offcutM2: 0, wasteM2: removedM2 - usedM2, unitCost });

  it('fiyatı bilinen ve bilinmeyen fire ayrı toplanır', () => {
    expect(sumWaste([kesim(3, 2, 400), kesim(1, 0.5, null)])).toEqual({
      removedM2: 4, usedM2: 2.5, offcutM2: 0, wasteM2: 1.5, wastePct: 37.5, wasteCost: 400, unknownCostM2: 0.5, cuts: 2,
    });
  });

  it('metrekareye göre sıralar, firesizi almaz, sığmayanları özetler', () => {
    const satir = (ad: string, wasteM2: number, wasteCost = 0) => ({ ad, wasteM2, wasteCost });
    const r = rankWaste([satir('a', 1), satir('yok', 0), satir('b', 5), satir('c', 1, 90), satir('d', 0.25)], 2);
    expect(r.rows.map((x) => x.ad)).toEqual(['b', 'c']);
    expect(r).toMatchObject({ moreCount: 2, moreM2: 1.25 });
  });
});
