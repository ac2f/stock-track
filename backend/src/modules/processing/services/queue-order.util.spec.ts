import { placeInSlots } from './queue-order.util';

describe('kuyruk sırası', () => {
  const queue = ['a1', 'a2', 'v1', 'a3', 'v2', 'v3'];

  it('süzülü listede sürüklenen işler yalnız kendi yerlerinde yer değiştirir', () => {
    expect(placeInSlots(queue, ['v3', 'v1', 'v2'])).toEqual(['a1', 'a2', 'v3', 'a3', 'v1', 'v2']);
  });

  it('bütün kuyruk verilince sıra aynen odur', () => {
    const next = ['v3', 'a1', 'a2', 'v1', 'a3', 'v2'];
    expect(placeInSlots(queue, next)).toEqual(next);
  });

  it('kuyrukta olmayan ve yinelenen kimlik sırayı bozmaz', () => {
    expect(placeInSlots(queue, ['a2', 'bitmis', 'a1', 'a2'])).toEqual(['a2', 'a1', 'v1', 'a3', 'v2', 'v3']);
  });
});
