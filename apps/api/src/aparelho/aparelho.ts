import { Body, Controller, HttpCode, Inject, Injectable, Logger, Module, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsInt, IsUUID, Max, Min, ValidateNested } from 'class-validator';
import { AuditService } from '../audit/audit.service';
import { AuthUser, CurrentUser } from '../auth/current-user.decorator';
import { MAILER, Mailer } from '../mail/mail';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { TenancyService } from '../tenancy/tenancy.service';

// Dois técnicos no mesmo celular: cada um só envia o que salvou. Quando o celular tem internet,
// quem está logado avisa aqui que há dados de outro técnico parados no aparelho. O dono recebe um
// aviso no painel e um e-mail, no máximo um por dia (de qualquer aparelho), só com a quantidade.

const DAY_MS = 24 * 60 * 60 * 1000;
const ACTION = 'DEVICE_PENDING_NOTICE';

class PendingOwnerDto {
  @IsUUID('4', { message: 'Identificador de usuário inválido.' })
  userId: string;

  @IsInt({ message: 'Quantidade inválida.' })
  @Min(1, { message: 'Quantidade inválida.' })
  @Max(100000, { message: 'Quantidade inválida.' })
  count: number;
}

export class PendingNoticeDto {
  @IsArray()
  @ArrayMaxSize(20, { message: 'No máximo 20 pessoas por aviso.' })
  @ValidateNested({ each: true })
  @Type(() => PendingOwnerDto)
  owners: PendingOwnerDto[];
}

type NoticeStatus = 'notified' | 'recent' | 'ignored';

const itens = (n: number) => `${n} ${n === 1 ? 'item' : 'itens'}`;

@Injectable()
export class AparelhoService {
  private readonly log = new Logger(AparelhoService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly tenancy: TenancyService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    @Inject(MAILER) private readonly mailer: Mailer,
  ) {}

  async pendingNotice(dto: PendingNoticeDto, user: AuthUser) {
    const results: { userId: string; status: NoticeStatus }[] = [];
    for (const owner of dto.owners) results.push({ userId: owner.userId, status: await this.notifyOwner(owner, user) });
    return { results };
  }

  private async notifyOwner(owner: PendingOwnerDto, reporter: AuthUser): Promise<NoticeStatus> {
    if (owner.userId === reporter.id) return 'ignored';
    // Só gente ativa desta organização. Para quem não é, a resposta é a mesma de "si mesmo":
    // não revela se o usuário existe.
    const member = await this.prisma.organizationMembership.findFirst({
      where: { organizationId: this.tenancy.organizationId(), userId: owner.userId, active: true, user: { active: true } },
      select: { user: { select: { id: true, name: true, email: true } } },
    });
    if (!member) return 'ignored';

    const recent = await this.prisma.auditLog.findFirst({
      where: { action: ACTION, entityId: owner.userId, createdAt: { gte: new Date(Date.now() - DAY_MS) } },
      select: { id: true },
    });
    if (recent) return 'recent';

    await this.audit.record({ userId: reporter.id, action: ACTION, entity: 'User', entityId: owner.userId, details: { count: owner.count } });
    const firstName = member.user.name.trim().split(/\s+/)[0];
    const um = owner.count === 1;
    const body =
      `Você tem ${itens(owner.count)} ${um ? 'salvo' : 'salvos'} no app do técnico que ainda não ${um ? 'foi enviado' : 'foram enviados'}. ` +
      `${um ? 'Ele só sobe' : 'Eles só sobem'} quando você entrar de novo no mesmo celular em que salvou.`;
    await this.notifications.notifyUsers([owner.userId], { type: 'DEVICE_PENDING', title: 'Dados não enviados no celular', body });
    try {
      await this.mailer.send({
        to: { email: member.user.email, name: member.user.name },
        subject: 'AgroIntegra: você tem dados não enviados no celular',
        text: `Olá, ${firstName}.\n\n${body}\n\nSe você não usa mais esse celular, avise a coordenação.\n\nAgroIntegra`,
        html:
          `<p>Olá, ${escapeHtml(firstName)}.</p><p>${escapeHtml(body)}</p>` +
          '<p>Se você não usa mais esse celular, avise a coordenação.</p><p>AgroIntegra</p>',
      });
    } catch (e) {
      // O aviso no painel já foi criado; o e-mail é um reforço. Sem dado pessoal no log.
      this.log.warn(JSON.stringify({ event: 'device_pending_email_failed', error: e instanceof Error ? e.message : String(e) }));
    }
    return 'notified';
  }
}

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

@ApiTags('aparelho')
@ApiBearerAuth()
@Controller('aparelho')
export class AparelhoController {
  constructor(private readonly service: AparelhoService) {}

  @Post('pendencias')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Avisa que há dados de outros técnicos parados neste celular.',
    description:
      'Cada técnico só envia o que salvou. O dono recebe aviso no painel e e-mail, no máximo 1 por dia. ' +
      'Resposta por pessoa: notified, recent (já avisado nas últimas 24 h) ou ignored (a própria pessoa ou fora da organização).',
  })
  pendencias(@Body() dto: PendingNoticeDto, @CurrentUser() user: AuthUser) {
    return this.service.pendingNotice(dto, user);
  }
}

@Module({ controllers: [AparelhoController], providers: [AparelhoService] })
export class AparelhoModule {}
