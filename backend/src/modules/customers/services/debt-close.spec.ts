import { ShopContext } from '../../../common/shop/shop-context';
import { closingDifference } from './debt-close';

const inReplay = <T>(fn: () => T): T => {
  const spy = jest.spyOn(ShopContext, 'current').mockReturnValue({ sync: { replay: { occurredAt: new Date() } } } as never);
  try {
    return fn();
  } finally {
    spy.mockRestore();
  }
};

/** Ekranda 500 borç görülüp 450 alınarak 50 indirim onaylandı; bu arada bakiye değişti. */
describe('borç kapatmada silinecek fark', () => {
  it('bakiye değişmediyse ya da ekran bakiye göndermediyse eskisi gibi tam sıfırlanır', () => {
    expect(closingDifference(500, 450, 500)).toBeNull();
    expect(closingDifference(500, 450)).toBeNull();
  });

  it('bakiye değiştiyse kapatmaz ve yeni bakiyeyi söyler', () => {
    expect(() => closingDifference(800, 450, 500)).toThrow('800,00');
    expect(() => closingDifference(300, 0, 500)).toThrow('bu arada değişti');
  });

  it('internet yokken alınıp sonradan gönderilen tahsilat da reddedilmez', () => {
    expect(closingDifference(800, 450, 500, true)).toBe(50);
  });

  it('sonradan gelen işlemde yalnız onaylanan fark yazılır', () => {
    inReplay(() => {
      expect(closingDifference(800, 450, 500)).toBe(50); // yeni 300 borç durur
      expect(closingDifference(800, 0, 500)).toBe(500);
      expect(closingDifference(300, 450, 500)).toBe(0); // borç zaten az: indirim yok, fazlası alacak kalır
      expect(closingDifference(470, 450, 500)).toBe(20); // indirim kalan borcu geçmez
      expect(closingDifference(400, 520, 500)).toBe(-20); // onaylanan fazla ödeme düzeltmesi
      expect(closingDifference(800, 520, 500)).toBe(0);
    });
  });
});
