import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AuthenticatedUser, CurrentUser } from '../../common/decorators/current-user.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { UserRole } from '../../common/enums/user-role.enum';
import { NoShop } from '../../common/shop/shop-access.decorator';
import { PrimaryOnly } from '../sync/sync.decorators';
import { AccountService } from './account.service';
import { BrandingService } from './branding.service';
import { CreatePlanDto, SetLicenseDto, SetLimitsDto, UpdateBrandingDto, UpdatePlanDto } from './dto/licensing.dto';
import { LicenseExempt } from './license.guard';
import { LicenseService } from './license.service';
import { PlansService } from './plans.service';
import { SessionsService } from './sessions.service';

/**
 * Sistem sahibinin lisans, paket, marka, işletme limiti ve cihaz yönetimi (Platform ekranı). Yalnız merkezde.
 */
@ApiTags('platform')
@ApiBearerAuth()
@NoShop()
@PrimaryOnly()
@Roles(UserRole.OWNER)
@Controller({ path: 'platform', version: '1' })
export class LicensingAdminController {
  constructor(
    private readonly plans: PlansService,
    private readonly license: LicenseService,
    private readonly branding: BrandingService,
    private readonly account: AccountService,
    private readonly sessions: SessionsService,
  ) {}

  // ── Paketler ──
  @Get('plans')
  listPlans() {
    return this.plans.list();
  }

  @Post('plans')
  createPlan(@Body() dto: CreatePlanDto) {
    return this.plans.create(dto);
  }

  @Patch('plans/:id')
  updatePlan(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdatePlanDto) {
    return this.plans.update(id, dto);
  }

  @Delete('plans/:id')
  @HttpCode(200)
  async removePlan(@Param('id', ParseUUIDPipe) id: string) {
    await this.plans.remove(id);
    return { ok: true };
  }

  // ── Kurulum lisansı ──
  @Get('license')
  licenseStatus() {
    return this.license.status();
  }

  /** Lisans salt okunurken de anahtar girilebilmeli (yoksa kurulum kendini kilitlerdi). */
  @LicenseExempt()
  @Put('license')
  setLicense(@Body() dto: SetLicenseDto) {
    return this.license.setKey(dto.key);
  }

  // ── Marka (beyaz etiket) ──
  @Get('branding')
  getBranding() {
    return this.branding.get();
  }

  @LicenseExempt()
  @Patch('branding')
  updateBranding(@Body() dto: UpdateBrandingDto) {
    return this.branding.update(dto);
  }

  // ── İşletme limitleri ve cihazlar ──
  @Get('limits')
  limitsOverview() {
    return this.account.overview();
  }

  @Get('businesses/:id/limits')
  businessLimits(@Param('id', ParseUUIDPipe) id: string) {
    return this.account.businessLimits(id);
  }

  @Patch('businesses/:id/limits')
  setLimits(@Param('id', ParseUUIDPipe) id: string, @Body() dto: SetLimitsDto) {
    return this.account.setOverride(id, dto.limits);
  }

  @Get('businesses/:id/sessions')
  businessSessions(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.account.groupSessions(user, id, user.sessionId ?? null);
  }

  @Delete('businesses/:id/sessions/:sessionId')
  @HttpCode(200)
  async revokeBusinessSession(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('sessionId', ParseUUIDPipe) sessionId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    await this.account.revokeGroupSession(user, id, sessionId);
    return { ok: true };
  }

  /** Bütün oturumları kapatır (ör. hesap el değiştirdi); sahibin kendi oturumu korunur. */
  @Delete('businesses/:id/sessions')
  @HttpCode(200)
  async revokeBusinessSessions(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthenticatedUser) {
    const { shopId } = await this.account.businessLimits(id);
    return { revoked: await this.sessions.revokeGroup(shopId, user.id, user.sessionId ?? null) };
  }
}

/** Oturumsuz: giriş ekranı ve başlık için marka bilgisi. */
@ApiTags('branding')
@Controller({ path: 'branding', version: '1' })
export class BrandingController {
  constructor(private readonly branding: BrandingService) {}

  @Public()
  @Get()
  get() {
    return this.branding.cached();
  }
}
