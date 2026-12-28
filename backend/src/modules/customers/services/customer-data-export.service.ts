import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, In } from 'typeorm';
import { CustomerLedgerEntry } from '../entities/customer-ledger-entry.entity';
import { Customer } from '../entities/customer.entity';
import { Payment } from '../entities/payment.entity';
import { ProcessingJob } from '../../processing/entities/processing-job.entity';
import { Quote } from '../../quotes/entities/quote.entity';
import { QuoteVersion } from '../../quotes/entities/quote-version.entity';
import { Sale } from '../../sales/entities/sale.entity';
import { QuoteRequest } from '../../customer-accounts/entities/quote-request.entity';
import { FieldAppointment } from '../../field/entities/field-appointment.entity';
import { FieldProof } from '../../field/entities/field-proof.entity';
import { Cheque } from '../../fiscal/entities/cheque.entity';
import { InstallmentPlan } from '../../fiscal/entities/installment.entity';
import { CustomerNoticeLog } from '../../notifications/customer/customer-notice-log.entity';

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
    const [ledger, payments, sales, quotes, jobs, cheques, installments, quoteRequests] = await Promise.all([
      m.find(CustomerLedgerEntry, { where: { customerId }, withDeleted: true, order: { createdAt: 'ASC' } }),
      m.find(Payment, { where: { customerId }, withDeleted: true, order: { createdAt: 'ASC' } }),
      m.find(Sale, { where: [{ buyerCustomerId: customerId }, { ownerCustomerId: customerId }], withDeleted: true }),
      m.find(Quote, { where: [{ buyerCustomerId: customerId }, { ownerCustomerId: customerId }], withDeleted: true }),
      m.find(ProcessingJob, { where: { customerId }, withDeleted: true }),
      m.find(Cheque, { where: { customerId }, withDeleted: true }),
      m.find(InstallmentPlan, { where: { customerId }, withDeleted: true }),
      m.find(QuoteRequest, { where: { customerId }, withDeleted: true }),
    ]);
    const bought = quotes.filter((q) => q.buyerCustomerId === customerId).map((q) => q.id);
    const linked = [
      ...(jobs.length ? [{ jobId: In(jobs.map((j) => j.id)) }] : []),
      ...(bought.length ? [{ quoteId: In(bought) }] : []),
    ];
    const [appointments, proofs, notices, quoteVersions] = await Promise.all([
      linked.length ? m.find(FieldAppointment, { where: linked, withDeleted: true }) : [],
      linked.length ? m.find(FieldProof, { where: linked, withDeleted: true }) : [], // dosyanın kendisi (data) seçilmez
      m.find(CustomerNoticeLog, { where: { customerId }, withDeleted: true, order: { createdAt: 'ASC' } }),
      bought.length ? m.find(QuoteVersion, { where: { quoteId: In(bought) }, order: { version: 'ASC' } }) : [],
    ]);
    return {
      exportedAt: new Date().toISOString(),
      kind: 'customer-data-export',
      customer,
      ledgerEntries: ledger,
      payments,
      sales,
      quotes,
      quoteVersions,
      processingJobs: jobs,
      cheques,
      installments,
      quoteRequests,
      appointments,
      proofs,
      notices,
    };
  }
}
