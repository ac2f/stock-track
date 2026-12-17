import { AnyAccountKind } from '../../common/decorators/account-kind.decorator';
import { BadRequestException, Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser, type AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { UserRole } from '../../common/enums/user-role.enum';
import { NoShop } from '../../common/shop/shop-access.decorator';
import { PrimaryOnly } from '../sync/sync.decorators';
import { AcceptLegalDto, ConsentDto, CreateLegalDocDto, UpdateLegalDocDto } from './legal.dto';
import { LEGAL_KINDS, type LegalKind } from './entities/legal-document.entity';
import { LegalService } from './legal.service';

/** Yasal metinler ve kabul kayıtları (docs/UYUM.md). Hiçbiri dükkân seçimi gerektirmez. */
@ApiTags('legal')
@Controller({ path: 'legal', version: '1' })
export class LegalController {
  constructor(private readonly legal: LegalService) {}

  /** Herkese açık: yayımlanmış güncel metinler (kayıt formu ve altbilgi bağlantıları). */
  @Public()
  @Get('current')
  current(@Query('for') audience?: string) {
    return this.legal.publicCurrent(audience === 'customer' ? 'customer' : audience === 'business' ? 'business' : undefined);
  }

  // ── Oturumdaki kullanıcı ──

  @ApiBearerAuth()
  @NoShop()
  // Müşteri hesapları da kendi yasal onaylarını ve verilerini yönetir (KVKK).
  @AnyAccountKind()
  @Get('me/status')
  status(@CurrentUser() user: AuthenticatedUser) {
    return this.legal.statusFor(user.id, user.kind === 'customer' ? 'customer' : 'business');
  }

  @ApiBearerAuth()
  @NoShop()
  // Müşteri hesapları da kendi yasal onaylarını ve verilerini yönetir (KVKK).
  @AnyAccountKind()
  @Post('me/accept')
  @HttpCode(200)
  accept(@CurrentUser() user: AuthenticatedUser, @Body() dto: AcceptLegalDto) {
    return this.legal.accept(user.id, dto.documentIds, 'gate');
  }

  /** İsteğe bağlı rıza (pazarlama vb.) ver / geri al. */
  @ApiBearerAuth()
  @NoShop()
  // Müşteri hesapları da kendi yasal onaylarını ve verilerini yönetir (KVKK).
  @AnyAccountKind()
  @Put('me/consents/:kind')
  consent(@CurrentUser() user: AuthenticatedUser, @Param('kind') kind: string, @Body() dto: ConsentDto) {
    if (!LEGAL_KINDS.includes(kind as LegalKind)) throw new BadRequestException('Geçersiz metin türü.');
    return this.legal.setConsent(user.id, kind as LegalKind, dto.granted, user.kind === 'customer' ? 'customer' : 'business');
  }

  /** KVKK: kullanıcı kendi verisini dışa aktarır. */
  @ApiBearerAuth()
  @NoShop()
  // Müşteri hesapları da kendi yasal onaylarını ve verilerini yönetir (KVKK).
  @AnyAccountKind()
  @Get('me/export')
  exportMine(@CurrentUser() user: AuthenticatedUser) {
    return this.legal.exportUserData(user.id);
  }

  // ── Sistem sahibi (yalnız merkez) ──

  @ApiBearerAuth()
  @NoShop()
  @PrimaryOnly()
  @Roles(UserRole.OWNER)
  @Get('admin/documents')
  adminList() {
    return this.legal.adminList();
  }

  @ApiBearerAuth()
  @NoShop()
  @PrimaryOnly()
  @Roles(UserRole.OWNER)
  @Post('admin/documents')
  create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateLegalDocDto) {
    return this.legal.createDraft(dto, user.id);
  }

  @ApiBearerAuth()
  @NoShop()
  @PrimaryOnly()
  @Roles(UserRole.OWNER)
  @Get('admin/templates')
  templates() {
    return this.legal.templates();
  }

  /** Güncel örnek şablonu o türün taslağına yükler (taslak yoksa yeni sürüm taslağı açar). */
  @ApiBearerAuth()
  @NoShop()
  @PrimaryOnly()
  @Roles(UserRole.OWNER)
  @Post('admin/templates/:kind')
  @HttpCode(200)
  fromTemplate(@CurrentUser() user: AuthenticatedUser, @Param('kind') kind: string) {
    if (!LEGAL_KINDS.includes(kind as LegalKind)) throw new BadRequestException('Geçersiz metin türü.');
    return this.legal.draftFromTemplate(kind as LegalKind, user.id);
  }

  @ApiBearerAuth()
  @NoShop()
  @PrimaryOnly()
  @Roles(UserRole.OWNER)
  @Patch('admin/documents/:id')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateLegalDocDto) {
    return this.legal.updateDraft(id, dto);
  }

  @ApiBearerAuth()
  @NoShop()
  @PrimaryOnly()
  @Roles(UserRole.OWNER)
  @Post('admin/documents/:id/publish')
  @HttpCode(200)
  publish(@Param('id', ParseUUIDPipe) id: string) {
    return this.legal.publish(id);
  }

  @ApiBearerAuth()
  @NoShop()
  @PrimaryOnly()
  @Roles(UserRole.OWNER)
  @Delete('admin/documents/:id')
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.legal.deleteDraft(id);
  }
}
