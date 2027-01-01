import { IsObject, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { guardInput } from './input-guard.pipe';

class Line {
  @IsOptional() @IsString() itemName?: string;
}
class Dto {
  @IsString() @MinLength(2) name: string;
  @IsOptional() @IsString() note?: string;
  @IsOptional() @IsString() @MaxLength(5) own?: string;
  @IsOptional() @IsString() @MinLength(2) newPassword?: string;
  @IsOptional() @IsObject() attributes?: Record<string, unknown>;
  items?: Line[];
}
const dto = (v: Partial<Dto>) => Object.assign(new Dto(), { name: 'Ali' }, v);

describe('giriş bekçisi', () => {
  it('boşluktan oluşan zorunlu adı reddeder, fazla boşluğu kırpar', () => {
    expect(() => guardInput(dto({ name: '   ' }))).toThrow('Ad boş bırakılamaz');
    expect(() => guardInput(dto({ name: ' a ' }))).toThrow('en az 2 karakter');
    const d = dto({ name: '  Ali  ' });
    guardInput(d);
    expect(d.name).toBe('Ali');
  });

  it('sınırı yazılmamış metni ve büyük JSON alanını sınırlar', () => {
    expect(() => guardInput(dto({ name: 'x'.repeat(501) }))).toThrow('çok uzun');
    expect(() => guardInput(dto({ note: 'x'.repeat(501) }))).not.toThrow();
    expect(() => guardInput(dto({ note: 'x'.repeat(10_001) }))).toThrow('çok uzun');
    expect(() => guardInput(dto({ attributes: { a: 'x'.repeat(20_001) } }))).toThrow('çok büyük');
    expect(() => guardInput(dto({ attributes: { a: 'x' } }))).not.toThrow();
  });

  it('parolanın boşluğuna dokunmaz; iç içe satırları da denetler', () => {
    const d = dto({ newPassword: ' gizli ', items: [Object.assign(new Line(), { itemName: '   ' })] });
    guardInput(d);
    expect(d.newPassword).toBe(' gizli ');
    expect(d.items![0].itemName).toBe('');
    expect(() => guardInput(dto({ items: [Object.assign(new Line(), { itemName: 'x'.repeat(501) })] }))).toThrow('çok uzun');
  });
});
