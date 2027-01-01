import { CorelService } from './corel.service';

/**
 * Malzeme listesinin sırası: müşteri kendi malzemesini getirdiyse en üstte
 * o görünür, ardından işletme stoğu. Arama ikisine de uygulanır.
 */
describe('CorelService', () => {
  const pleksi = (id: string, color: string, extra = {}) => ({
    id,
    name: `Pleksi ${color}`,
    brand: 'Akpolimer',
    color,
    variant: 'Dökme',
    thicknessMm: '2.80',
    widthMm: '1220.00',
    heightMm: '2440.00',
    quantityInStock: '4.00',
    template: { name: 'Pleksi', category: { name: 'Pleksi' } },
    ...extra,
  });

  function build(opts: {
    owned?: { plate_id: string; qty: string }[];
    ownedPlates?: unknown[];
    business?: unknown[];
    customers?: unknown[];
    quotes?: unknown[];
    levels?: unknown[];
    folders?: Record<string, unknown>;
  }) {
    const qb = {
      select: jest.fn().mockReturnThis(),
      addSelect: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      groupBy: jest.fn().mockReturnThis(),
      getRawMany: jest.fn(() => Promise.resolve(opts.owned ?? [])),
    };
    const platesRepo = {
      find: jest
        .fn()
        .mockImplementationOnce(() =>
          Promise.resolve(
            opts.owned?.length
              ? (opts.ownedPlates ?? [])
              : (opts.business ?? []),
          ),
        )
        .mockImplementationOnce(() => Promise.resolve(opts.business ?? [])),
    };
    const customersRepo = {
      find: jest.fn(() => Promise.resolve(opts.customers ?? [])),
      findOne: jest.fn(() => Promise.resolve(null)),
    };
    const stockLevelsRepo = {
      createQueryBuilder: jest.fn(() => qb),
      find: jest.fn(() => Promise.resolve(opts.levels ?? [])),
    };
    const quotesRepo = {
      find: jest.fn(() => Promise.resolve(opts.quotes ?? [])),
      findOne: jest.fn(({ where }: { where: { id: string } }) =>
        Promise.resolve(
          (opts.quotes as { id: string }[] | undefined)?.find(
            (q) => q.id === where.id,
          ) ?? null,
        ),
      ),
    };
    const settings = {
      getBusiness: jest.fn(() => Promise.resolve({ name: 'Acme Reklam' })),
      getFolderSettings: jest.fn(() =>
        Promise.resolve({
          shopName: 'Merkez',
          enabled: true,
          code: 'merkez',
          customCode: '',
          materialSaleFolders: true,
          dayRoot: '',
          ...opts.folders,
        }),
      ),
    };
    return new CorelService(
      customersRepo as never,
      platesRepo as never,
      stockLevelsRepo as never,
      quotesRepo as never,
      settings as never,
    );
  }

  const lines = (body: string) =>
    body
      .trim()
      .split('\n')
      .filter((l) => !l.startsWith('#'));

  it('müşterinin malzemesi işletme stoğundan önce gelir', async () => {
    const svc = build({
      owned: [{ plate_id: 'm1', qty: '2.00' }],
      ownedPlates: [pleksi('m1', 'Siyah')],
      business: [pleksi('b1', 'Beyaz'), pleksi('b2', 'Kırmızı')],
    });

    const out = lines(
      await svc.materials('11111111-1111-1111-1111-111111111111'),
    );

    expect(out.map((l) => l.split('\t').slice(0, 2))).toEqual([
      ['m1', 'C'],
      ['b1', 'B'],
      ['b2', 'B'],
    ]);
    expect(out[0].split('\t')[9]).toBe('2');
    expect(out[1].split('\t')[9]).toBe('4');
  });

  it('arama Türkçe harfe duyarsızdır', async () => {
    const svc = build({
      business: [pleksi('b1', 'Beyaz'), pleksi('b2', 'Kırmızı')],
    });

    const out = lines(await svc.materials(undefined, 'kirmizi'));

    expect(out).toHaveLength(1);
    expect(out[0].split('\t')[6]).toBe('kirmizi');
  });

  it('müşteri aramasında adı aranan metinle başlayan önce gelir', async () => {
    const svc = build({
      customers: [
        { id: 'c1', name: 'Mehmet', companyName: 'Yıldız Öztürk Tabela' },
        { id: 'c2', name: 'Ayşe', companyName: 'Öztürk Reklam' },
        { id: 'c3', name: 'Can', companyName: 'Mavi Ajans' },
      ],
    });

    const out = lines(await svc.customers('ozturk'));

    expect(out.map((l) => l.split('\t')[0])).toEqual(['c2', 'c1']);
    expect(out[0].split('\t')[1]).toBe('ozturk-reklam');
  });

  it('teklif kullanımı yalnız tabaka kalemlerini verir', async () => {
    const sheet = { ...pleksi('p1', 'Beyaz'), measurementType: 'area' };
    const roll = { ...pleksi('p2', 'Profil'), measurementType: 'length' };
    const svc = build({
      quotes: [
        {
          id: 'q1',
          quoteNo: 'TKF-2026-0001',
          status: 'draft',
          createdAt: new Date('2026-10-17T10:00:00Z'),
          items: [
            {
              id: 'i1',
              quantity: '1',
              widthMm: '1220',
              heightMm: '900',
              plate: sheet,
            },
            { id: 'i2', quantity: '3', plate: roll },
            { id: 'i3', quantity: '1', plate: null, itemName: 'Montaj' },
          ],
        },
      ],
    });

    const qs = lines(await svc.quotes('c1'));
    expect(qs).toEqual(['q1\tTKF-2026-0001\t2026-10-17\tdraft\t1']);

    const used = lines(await svc.quoteUsage('q1'));
    expect(used).toHaveLength(1);
    expect(used[0].split('\t').slice(0, 3)).toEqual(['i1', 'Q', 'pleksi']);
    expect(used[0].split('\t').slice(7, 9)).toEqual(['1220', '900']);
  });

  it('işe dönüşen teklif: tabakanın dönüşümden önceki tam ölçüsü ve klasör adı', async () => {
    // Dönüşüm plakanın kalan boyunu 2440'tan 1540'a düşürdü; kalemde
    // kaydedilen tabaka ölçüsü geçer.
    const cut = { ...pleksi('p1', 'Beyaz', { heightMm: '1540.00' }), measurementType: 'area', addedAt: '2026-01-13' };
    const roll = { ...pleksi('p2', 'Profil'), measurementType: 'length' };
    const svc = build({
      quotes: [
        {
          id: 'q1',
          quoteNo: 'TKF-2026-0007',
          status: 'converted',
          buyerCustomerId: 'c1',
          buyerCustomer: { name: 'Ali Veli', companyName: 'Öztürk Reklam' },
          createdAt: new Date('2026-10-17T10:00:00Z'),
          convertedAt: new Date('2026-10-18T08:30:00Z'),
          items: [
            {
              id: 'i1',
              quantity: '2',
              widthMm: '1220',
              heightMm: '900',
              sheetWidthMm: '1220.00',
              sheetHeightMm: '2440.00',
              plate: cut,
            },
            { id: 'i2', quantity: '3', plate: roll },
          ],
        },
      ],
    });

    const [job] = await svc.jobs('2026-10-18T00:00:00Z');
    // Tam tabaka satışında plaka stoktan silinir (soft-delete): yine de
    // yüklenmeli, silinmiş teklifler ise dışarıda kalmalı.
    const findArgs = (svc as unknown as { quotesRepo: { find: jest.Mock } }).quotesRepo.find.mock.calls.at(-1)[0];
    expect(findArgs.withDeleted).toBe(true);
    expect(findArgs.where.deletedAt).toBeDefined();
    expect(job).toMatchObject({
      id: 'q1',
      quoteNo: 'TKF-2026-0007',
      convertedAt: '2026-10-18T08:30:00.000Z',
      customerFolder: 'ozturk-reklam',
      customerLabel: 'Ozturk Reklam (Ali Veli)',
    });
    expect(job.shopCode).toBe('merkez');
    expect(job.sheets).toEqual([
      {
        itemId: 'i1',
        purpose: 'cut',
        ownerKind: 'business',
        owner: 'merkez',
        stockDate: '2026-01-13',
        label: 'Pleksi 2.8mm Akpolimer Dokme Beyaz 1220x2440',
        kind: 'pleksi',
        thicknessUm: '2800',
        brand: 'akpolimer',
        variant: 'dokme',
        color: 'beyaz',
        sheetWidthMm: 1220,
        sheetHeightMm: 2440,
        usedWidthMm: 1220,
        usedHeightMm: 900,
        quantity: 2,
      },
    ]);
  });

  it('teklif listesi müşteri ister', async () => {
    await expect(build({}).quotes(undefined)).rejects.toThrow('customerId');
  });

  it('ping işletme adını ve klasör kodunu döner', async () => {
    await expect(build({}).ping()).resolves.toBe(
      '#ac2f-corel 1\nok\tAcme Reklam\tmerkez\n',
    );
  });

  describe('runner işleri: malzeme satışı ve malzemenin sahibi', () => {
    const sheet = (id: string, color: string) => ({
      ...pleksi(id, color),
      measurementType: 'area',
    });
    const quote = (items: unknown[], extra = {}) => ({
      id: 'q1',
      quoteNo: 'TKF-2026-0009',
      status: 'converted',
      buyerCustomerId: 'c1',
      buyerCustomer: { name: 'Ali Veli', companyName: 'Öztürk Reklam' },
      createdAt: new Date('2026-10-17T10:00:00Z'),
      convertedAt: new Date('2026-10-18T08:30:00Z'),
      items,
      ...extra,
    });

    it('yalnız satılan tabaka malzeme satışıdır; aynı tabakanın satış + işlemesi bir kez, kesim olarak sayılır', async () => {
      const svc = build({
        quotes: [
          quote([
            // Beyaz: satılıp kesiliyor (satış + işleme aynı tabakada).
            { id: 's1', lineKind: 'sale', plateId: 'p1', stockSource: 'business', quantity: '1', plate: sheet('p1', 'Beyaz') },
            { id: 'k1', lineKind: 'processing', plateId: 'p1', quantity: '1', plate: sheet('p1', 'Beyaz') },
            // Siyah: yalnız satış, kesim yok.
            { id: 's2', lineKind: 'sale', plateId: 'p2', stockSource: 'business', quantity: '2', plate: sheet('p2', 'Siyah') },
          ]),
        ],
      });
      const [job] = await svc.jobs();
      expect(job.sheets.map((x) => [x.itemId, x.purpose, x.ownerKind, x.owner])).toEqual([
        ['s1', 'cut', 'business', 'merkez'],
        ['s2', 'sale', 'business', 'merkez'],
      ]);
      // Eklentinin "kullanılan parça" işi yalnız kesilen tabakayı görür.
      expect(lines(await svc.quoteUsage('q1')).map((l) => l.split('\t')[0])).toEqual(['s1']);
    });

    it('müşterinin malzemesi: dönüşümde kaydedilen sahip, yoksa stok seviyesinin sahibi', async () => {
      const svc = build({
        quotes: [
          quote([
            { id: 'k1', lineKind: 'processing', plateId: 'p1', quantity: '1', plate: sheet('p1', 'Beyaz'),
              materialOwnerKind: 'customer', materialOwnerId: 'c9' },
            // Eski kalem: sahip kaydedilmemiş, stok seviyesi c1'in.
            { id: 'k2', lineKind: 'processing', plateId: 'p2', quantity: '1', plate: sheet('p2', 'Siyah') },
            // Konsinye satış: teklifteki sahip.
            { id: 's3', lineKind: 'sale', plateId: 'p3', stockSource: 'consignment_tracked', quantity: '1', plate: sheet('p3', 'Mavi') },
          ], { ownerCustomerId: 'c7' }),
        ],
        levels: [
          { plateId: 'p2', ownerCustomerId: null, quantity: '0.10' },
          { plateId: 'p2', ownerCustomerId: 'c1', quantity: '1.00' },
        ],
        customers: [
          { id: 'c9', name: 'Mehmet', companyName: 'Çınar Tabela Reklam Ltd' },
          { id: 'c1', name: 'Ali Veli', companyName: 'Öztürk Reklam' },
          { id: 'c7', name: 'Ayşe Konsinye', companyName: null },
        ],
      });
      const [job] = await svc.jobs();
      expect(job.sheets.map((x) => [x.itemId, x.purpose, x.ownerKind, x.owner])).toEqual([
        ['k1', 'cut', 'customer', 'cinar-tabela-reklam'],
        ['k2', 'cut', 'customer', 'ozturk-reklam'],
        ['s3', 'sale', 'customer', 'ayse-konsinye'],
      ]);
    });

    it('dükkânda klasör oluşturucu kapalıysa iş yok; malzeme satışı klasörü kapalıysa yalnız kesim', async () => {
      const items = [
        { id: 'k1', lineKind: 'processing', plateId: 'p1', quantity: '1', plate: sheet('p1', 'Beyaz') },
        { id: 's2', lineKind: 'sale', plateId: 'p2', stockSource: 'business', quantity: '1', plate: sheet('p2', 'Siyah') },
      ];
      expect(await build({ quotes: [quote(items)], folders: { enabled: false } }).jobs()).toEqual([]);
      const [job] = await build({ quotes: [quote(items)], folders: { materialSaleFolders: false } }).jobs();
      expect(job.materialSaleFolders).toBe(false);
      expect(job.sheets.map((x) => x.itemId)).toEqual(['k1']);
    });

    describe('geriye dönük kayıt (skipFolders)', () => {
      const items = [
        { id: 'k1', lineKind: 'processing', plateId: 'p1', quantity: '1', plate: sheet('p1', 'Beyaz') },
      ];
      const backdated = () =>
        quote(items, {
          skipFolders: true,
          quoteDate: new Date('2026-03-02T09:00:00Z'),
          foldersRequestedAt: new Date('2026-10-18T09:00:00Z'),
        });

      it('otomatik iş listesi geriye dönük teklifleri hiç sorgulamaz', async () => {
        const svc = build({ quotes: [quote(items)] });
        await svc.jobs();
        const repo = (svc as unknown as { quotesRepo: { find: jest.Mock } }).quotesRepo;
        expect(repo.find.mock.calls[0][0].where.skipFolders).toBe(false);
      });

      it('elle istenen geriye dönük teklifin klasörü teklifin GERÇEK gününe açılır', async () => {
        const svc = build({ quotes: [backdated()] });
        const [job] = await svc.requestedJobs();
        expect(job.createdAt).toBe('2026-03-02T09:00:00.000Z');
        expect(job.convertedAt).toBe('2026-03-02T09:00:00.000Z');
      });

      it('yeniden istenenlerin açılmışları sorguda elenir (eskiler yeni isteğin yerini tutmaz)', async () => {
        const svc = build({ quotes: [] });
        const { quotesRepo } = svc as unknown as { quotesRepo: { find: jest.Mock } };
        await svc.requestedJobs(50);
        const opts = quotesRepo.find.mock.calls[0][0] as Record<string, any>;
        expect(opts.take).toBe(50);
        const sql = opts.where.foldersCreatedAt.getSql('Quote.foldersCreatedAt');
        expect(sql).toBe('(Quote.foldersCreatedAt IS NULL OR Quote.foldersCreatedAt < Quote.foldersRequestedAt)');
      });

      it('bugünün teklifinde tarihler dönüşüm anıdır', async () => {
        const svc = build({ quotes: [quote(items)] });
        const [job] = await svc.jobs();
        expect(job.createdAt).toBe('2026-10-17T10:00:00.000Z');
        expect(job.convertedAt).toBe('2026-10-18T08:30:00.000Z');
      });
    });
  });
});
