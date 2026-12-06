import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { CustomerLedgerEntry } from '../entities/customer-ledger-entry.entity';
import { Customer } from '../entities/customer.entity';
import { Payment } from '../entities/payment.entity';
import { ProcessingJob } from '../../processing/entities/processing-job.entity';
import { Quote } from '../../quotes/entities/quote.entity';
import { Sale } from '../../sales/entities/sale.entity';

/**
 * KVKK erişim hakkı: bir müşterinin işletmedeki tüm verisini tek JSON'da verir.
 * Sorgular dükkân bağlamıyla süzülür (başka işletmenin kaydı karışmaz); portal
 * jetonu gibi gizli alanlar dahil edilmez.
 */
@Injectable()
export class CustomerDataExportService {
  constructor(@InjectDataSource() private readonly ds: DataSource) {}

  async export(customerId: string) {
    const m = this.ds.manager;
    const customer = await m.findOne(Customer, { where: { id: customerId }, withDeleted: true });
    if (!customer) throw new NotFoundException('Müşteri bulunamadı.');
    const [ledger, payments, sales, quotes, jobs] = await Promise.all([
      m.find(CustomerLedgerEntry, { where: { customerId }, withDeleted: true, order: { createdAt: 'ASC' } }),
      m.find(Payment, { where: { customerId }, withDeleted: true, order: { createdAt: 'ASC' } }),
      m.find(Sale, { where: [{ buyerCustomerId: customerId }, { ownerCustomerId: customerId }], withDeleted: true }),
      m.find(Quote, { where: [{ buyerCustomerId: customerId }, { ownerCustomerId: customerId }], withDeleted: true }),
      m.find(ProcessingJob, { where: { customerId }, withDeleted: true }),
    ]);
    return {
      exportedAt: new Date().toISOString(),
      kind: 'customer-data-export',
      customer,
      ledgerEntries: ledger,
      payments,
      sales,
      quotes,
      processingJobs: jobs,
    };
  }
}
