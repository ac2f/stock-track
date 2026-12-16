import { dueReminder } from './quote-share.service';

describe('Yanıtsız teklif hatırlatması', () => {
  const sent = new Date('2026-12-01T10:00:00Z');
  const at = (d: number) => sent.getTime() + d * 86_400_000;

  it('3. günde bir kez, 7. günde yeniden', () => {
    expect(dueReminder(sent, null, at(2))).toBeNull();
    expect(dueReminder(sent, null, at(3))).toBe(3);
    expect(dueReminder(sent, new Date(at(3)), at(5))).toBeNull();
    expect(dueReminder(sent, new Date(at(3)), at(7))).toBe(7);
    expect(dueReminder(sent, new Date(at(7)), at(10))).toBeNull();
  });

  it('hiç hatırlatılmamış eski teklifte yalnız en büyük eşik', () => {
    expect(dueReminder(sent, null, at(9))).toBe(7);
  });
});
