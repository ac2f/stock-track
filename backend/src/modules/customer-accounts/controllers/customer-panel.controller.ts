import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  Res,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { RateLimit } from '../../../common/cache/rate-limit';
import { AuthenticatedUser, CurrentUser } from '../../../common/decorators/current-user.decorator';
import { CustomerAccountOnly } from '../../../common/decorators/account-kind.decorator';
import { NoShop } from '../../../common/shop/shop-access.decorator';
import { PrimaryOnly, SyncSkip } from '../../sync/sync.decorators';
import { downloadHeaders, contentDisposition, ATTACHMENT_MAX_BYTES } from '../../../common/files/upload-check.util';
import {
  ChangeCustomerPasswordDto,
  CreateQuoteRequestDto,
  CustomerQuoteDecisionDto,
  CustomerRevisionDto,
  QueryPanelDirectoryDto,
  RedeemInviteDto,
  RequestLinkDto,
  UpdateCustomerProfileDto,
} from '../dto/customer-account.dto';
import { IdentityService } from '../../identity/identity.service';
import { ProofResponseDto } from '../../field/dto/field.dto';
import { CustomerScope, FieldCustomerService } from '../../field/services/field-customer.service';
import { CustomerAccountsService } from '../services/customer-accounts.service';
import { QuoteShareService } from '../../quotes/services/quote-share.service';
import { CustomerPanelService } from '../services/customer-panel.service';

/**
 * Müşteri paneli: YALNIZ müşteri hesabı (AccountKindGuard) ve yalnız merkezde. Her uç, oturumdaki hesabı
 * `requireActive` ile çözer; kimlik istekten (id) değil jetondan gelir, bu yüzden başka müşterinin verisi
 * adreslenemez. Dükkân seçilmez (@NoShop): işletme verisi hizmet katmanında müşteriye açık alanlarla süzülür.
 */
@ApiTags('customer-panel')
@ApiBearerAuth()
@CustomerAccountOnly()
@NoShop()
@PrimaryOnly()
@Controller({ path: 'customer-panel', version: '1' })
export class CustomerPanelController {
  constructor(
    private readonly accounts: CustomerAccountsService,
    private readonly panel: CustomerPanelService,
    private readonly identity: IdentityService,
    private readonly field: FieldCustomerService,
    private readonly share: QuoteShareService,
  ) {}

  /** Prova/iş dosyası uçlarının kapsamı: yalnız oturumdaki etkin hesap (kimlik jetondan gelir). */
  private async scope(u: AuthenticatedUser): Promise<CustomerScope> {
    const acc = await this.accounts.requireActive(u.id);
    return { kind: 'account', accountId: acc.id, name: (acc.companyName || acc.fullName).slice(0, 160) };
  }

  // ── Profil ─────────────────────────────────────────────────────────

  @Get('profile')
  profile(@CurrentUser() u: AuthenticatedUser) {
    return this.accounts.profile(u.id);
  }

  @SyncSkip()
  @Patch('profile')
  updateProfile(@CurrentUser() u: AuthenticatedUser, @Body() dto: UpdateCustomerProfileDto) {
    return this.accounts.updateProfile(u.id, dto);
  }

  @SyncSkip()
  @RateLimit({ name: 'cust-pwd', by: 'user', limit: 10, windowSeconds: 900, message: 'Çok sık parola değişikliği denendi.' })
  @Post('change-password')
  @HttpCode(200)
  async changePassword(@CurrentUser() u: AuthenticatedUser, @Body() dto: ChangeCustomerPasswordDto) {
    // Tek yol: işletme hesaplarıyla aynı kural ve davranış (diğer cihazlar kapanır, bu oturum açık kalır).
    await this.accounts.requireActive(u.id);
    return this.identity.changePassword(u, { ...dto, revokeOthers: true });
  }

  @Get('summary')
  async summary(@CurrentUser() u: AuthenticatedUser) {
    return this.panel.summary(await this.accounts.requireActive(u.id));
  }

  // ── Rehber ─────────────────────────────────────────────────────────

  @RateLimit({ name: 'cust-directory', by: 'user', limit: 120, windowSeconds: 60 })
  @Get('directory')
  async directory(@CurrentUser() u: AuthenticatedUser, @Query() q: QueryPanelDirectoryDto) {
    const acc = await this.accounts.requireActive(u.id);
    return this.panel.directory(acc, { ...q, page: q.page ?? 1, limit: q.limit ?? 20 });
  }

  // ── Talepler ───────────────────────────────────────────────────────

  @SyncSkip()
  @RateLimit(
    { name: 'cust-request-user', by: 'user', limit: 20, windowSeconds: 86_400, message: 'Bugünkü talep hakkınız doldu; yarın yeniden deneyin.' },
    { name: 'cust-request-ip', by: 'ip', limit: 60, windowSeconds: 86_400 },
  )
  @Post('requests')
  async createRequest(@CurrentUser() u: AuthenticatedUser, @Body() dto: CreateQuoteRequestDto) {
    return this.panel.createRequest(await this.accounts.requireActive(u.id), u.email, dto);
  }

  @Get('requests')
  async listRequests(@CurrentUser() u: AuthenticatedUser) {
    return this.panel.listRequests(await this.accounts.requireActive(u.id));
  }

  @Get('requests/:id')
  async getRequest(@CurrentUser() u: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.panel.getRequest(await this.accounts.requireActive(u.id), id);
  }

  @SyncSkip()
  @Post('requests/:id/cancel')
  @HttpCode(200)
  async cancelRequest(@CurrentUser() u: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.panel.cancelRequest(await this.accounts.requireActive(u.id), id);
  }

  /** Ek dosya: boyut ve tür (imza baytlarından) hizmet katmanında doğrulanır; SVG/HTML reddedilir. */
  @SyncSkip()
  @RateLimit({ name: 'cust-attach', by: 'user', limit: 40, windowSeconds: 3600, message: 'Çok fazla dosya yüklendi. Bir saat sonra deneyin.' })
  @Post('requests/:id/attachments')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: ATTACHMENT_MAX_BYTES + 1, files: 1 } }))
  async addAttachment(
    @CurrentUser() u: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @UploadedFile() file?: { buffer?: Buffer; originalname?: string; size?: number },
  ) {
    if (!file) throw new BadRequestException('Dosya (file) gerekli.');
    return this.panel.addAttachment(await this.accounts.requireActive(u.id), id, file);
  }

  @Get('requests/:id/attachments/:attId')
  async attachment(
    @CurrentUser() u: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('attId', ParseUUIDPipe) attId: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    const f = await this.panel.attachmentFile(await this.accounts.requireActive(u.id), id, attId);
    res.set({
      'Content-Type': f.mimeType,
      'Content-Disposition': contentDisposition(f.fileName),
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; sandbox",
    });
    return new StreamableFile(f.data);
  }

  // ── Teklifler ──────────────────────────────────────────────────────

  @Get('quotes')
  async listQuotes(@CurrentUser() u: AuthenticatedUser) {
    return this.panel.listQuotes(await this.accounts.requireActive(u.id));
  }

  @Get('quotes/:id')
  async getQuote(@CurrentUser() u: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    const quote = await this.panel.getQuote(await this.accounts.requireActive(u.id), id);
    await this.share.recordView(id).catch(() => undefined);
    return quote;
  }

  @SyncSkip()
  @RateLimit({ name: 'cust-decide', by: 'user', limit: 60, windowSeconds: 3600 })
  @Post('quotes/:id/accept')
  @HttpCode(200)
  async accept(@CurrentUser() u: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CustomerQuoteDecisionDto) {
    return this.panel.decideQuote(await this.accounts.requireActive(u.id), id, 'accepted', dto.note, dto.seen);
  }

  @SyncSkip()
  @RateLimit({ name: 'cust-decide', by: 'user', limit: 60, windowSeconds: 3600 })
  @Post('quotes/:id/reject')
  @HttpCode(200)
  async reject(@CurrentUser() u: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CustomerQuoteDecisionDto) {
    return this.panel.decideQuote(await this.accounts.requireActive(u.id), id, 'rejected', dto.note, dto.seen);
  }

  @SyncSkip()
  @RateLimit({ name: 'cust-decide', by: 'user', limit: 60, windowSeconds: 3600 })
  @Post('quotes/:id/revision')
  @HttpCode(200)
  async revision(@CurrentUser() u: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CustomerRevisionDto) {
    return this.panel.decideQuote(await this.accounts.requireActive(u.id), id, 'revision', dto.note);
  }

  // ── Hesap bağlama, cari, siparişler ────────────────────────────────

  @Get('links')
  async links(@CurrentUser() u: AuthenticatedUser) {
    return this.panel.listLinks(await this.accounts.requireActive(u.id));
  }

  /** Davet kodu denemesi sıkı sınırlıdır (kod tahmini). */
  @SyncSkip()
  @RateLimit(
    { name: 'cust-invite-user', by: 'user', limit: 10, windowSeconds: 900, message: 'Çok fazla kod denendi. 15 dakika sonra tekrar deneyin.' },
    { name: 'cust-invite-ip', by: 'ip', limit: 40, windowSeconds: 900 },
  )
  @Post('links/redeem')
  @HttpCode(200)
  async redeem(@CurrentUser() u: AuthenticatedUser, @Body() dto: RedeemInviteDto) {
    return this.panel.redeemInvite(await this.accounts.requireActive(u.id), dto.code);
  }

  @SyncSkip()
  @RateLimit({ name: 'cust-link-req', by: 'user', limit: 10, windowSeconds: 86_400, message: 'Bugünkü bağlanma isteği hakkınız doldu.' })
  @Post('links')
  async requestLink(@CurrentUser() u: AuthenticatedUser, @Body() dto: RequestLinkDto) {
    return this.panel.requestLink(await this.accounts.requireActive(u.id), dto);
  }

  @SyncSkip()
  @Delete('links/:id')
  async removeLink(@CurrentUser() u: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.panel.removeLink(await this.accounts.requireActive(u.id), id);
  }

  @Get('links/:id/statement')
  async statement(@CurrentUser() u: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.panel.statement(await this.accounts.requireActive(u.id), id);
  }

  @Get('links/:id/materials')
  async materials(@CurrentUser() u: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.panel.materials(await this.accounts.requireActive(u.id), id);
  }

  @Get('orders')
  async orders(@CurrentUser() u: AuthenticatedUser) {
    return this.panel.orders(await this.accounts.requireActive(u.id));
  }

  // ── Prova onayı (tasarım) ve müşteriye açılmış iş dosyaları ─────────

  @Get('proofs')
  async proofs(@CurrentUser() u: AuthenticatedUser) {
    return this.field.listProofs(await this.scope(u));
  }

  @Get('proofs/:id/file')
  async proofFile(@CurrentUser() u: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string, @Res({ passthrough: true }) res: Response) {
    const f = await this.field.proofFile(await this.scope(u), id);
    res.set(downloadHeaders(f.mimeType, f.fileName));
    return new StreamableFile(f.data);
  }

  @SyncSkip()
  @RateLimit({ name: 'cust-decide', by: 'user', limit: 60, windowSeconds: 3600 })
  @Post('proofs/:id/approve')
  @HttpCode(200)
  async approveProof(@CurrentUser() u: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ProofResponseDto, @Req() req: Request) {
    return this.field.respond(await this.scope(u), id, 'approved', dto.note, req.ip ?? null);
  }

  @SyncSkip()
  @RateLimit({ name: 'cust-decide', by: 'user', limit: 60, windowSeconds: 3600 })
  @Post('proofs/:id/revision')
  @HttpCode(200)
  async reviseProof(@CurrentUser() u: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ProofResponseDto, @Req() req: Request) {
    return this.field.respond(await this.scope(u), id, 'revision', dto.note, req.ip ?? null);
  }

  @Get('job-files')
  async jobFiles(@CurrentUser() u: AuthenticatedUser) {
    return this.field.listFiles(await this.scope(u));
  }

  @Get('job-files/:id')
  async jobFile(@CurrentUser() u: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string, @Res({ passthrough: true }) res: Response) {
    const f = await this.field.file(await this.scope(u), id);
    res.set(downloadHeaders(f.mimeType, f.fileName));
    return new StreamableFile(f.data);
  }
}
