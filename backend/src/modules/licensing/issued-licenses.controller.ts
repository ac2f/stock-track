import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AuthenticatedUser, CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { UserRole } from '../../common/enums/user-role.enum';
import { NoShop } from '../../common/shop/shop-access.decorator';
import { PrimaryOnly } from '../sync/sync.decorators';
import {
  CreateInstallationLicenseDto,
  CreateIssuedLicenseDto,
  ExpiringQueryDto,
  ListIssuedLicensesDto,
  RevokeIssuedLicenseDto,
  ReviseIssuedLicenseDto,
} from './dto/issued-license.dto';
import { IssuedLicensesService } from './issued-licenses.service';

/**
 * Platform › Lisans: panelden lisans anahtarı oluşturma, düzenleme, görüntüleme ve iptal. SADECE sistem sahibi
 * (UserRole.OWNER): sınıf düzeyinde @Roles(OWNER) + @NoShop + @PrimaryOnly. İşletme yöneticisi, çalışan, müşteri
 * hesabı ve oturumsuz çağrı bu uçlara giremez (bkz. licensing-authz.spec.ts ve scripts/check-license-admin.mjs).
 */
@ApiTags('platform')
@ApiBearerAuth()
@NoShop()
@PrimaryOnly()
@Roles(UserRole.OWNER)
@Controller({ path: 'platform/licenses', version: '1' })
export class IssuedLicensesController {
  constructor(private readonly licenses: IssuedLicensesService) {}

  /** İmzalama anahtarı yapılandırılmış mı (özel anahtar asla dönmez; yalnız açık anahtar). */
  @Get('signer')
  signer() {
    return this.licenses.signerStatus();
  }

  @Get()
  list(@Query() q: ListIssuedLicensesDto) {
    return this.licenses.list(q);
  }

  /** Süresi bitmek üzere / dolmuş işletmeler (süre uzat, ek limit tanımla için). */
  @Get('expiring')
  expiring(@Query() q: ExpiringQueryDto) {
    return this.licenses.expiring(q.days ?? 30);
  }

  @Get(':id')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.licenses.get(id);
  }

  @Post()
  create(@Body() dto: CreateIssuedLicenseDto, @CurrentUser() user: AuthenticatedUser) {
    return this.licenses.create(dto, user);
  }

  /** Kurulum lisansı (STL1) üretir. */
  @Post('installation')
  createInstallation(@Body() dto: CreateInstallationLicenseDto, @CurrentUser() user: AuthenticatedUser) {
    return this.licenses.createInstallation(dto, user);
  }

  /** Düzenleme = yeni imzalı sürüm; eski sürüm iptal olur. */
  @Patch(':id')
  revise(@Param('id', ParseUUIDPipe) id: string, @Body() dto: ReviseIssuedLicenseDto, @CurrentUser() user: AuthenticatedUser) {
    return this.licenses.revise(id, dto, user);
  }

  @Post(':id/revoke')
  @HttpCode(200)
  revoke(@Param('id', ParseUUIDPipe) id: string, @Body() dto: RevokeIssuedLicenseDto, @CurrentUser() user: AuthenticatedUser) {
    return this.licenses.revoke(id, dto, user);
  }
}
