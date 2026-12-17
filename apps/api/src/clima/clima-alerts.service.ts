import { Inject, Injectable, Logger, NotFoundException, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { SchedulerRegistry } from '@nestjs/schedule';
import { Prisma, WeatherAlert, WeatherAlertMatch } from '@prisma/client';
import { CronJob } from 'cron';
import { randomUUID } from 'node:crypto';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { TenancyService } from '../tenancy/tenancy.service';
import { CLIMA_CONFIG, ClimaConfig } from './clima.config';
import { CLIMA_FETCH, ExternalSourceError, fetchJson, FetchLike } from './http-json';
import { IbgeClient } from './ibge.client';
import { ALERT_ATTRIBUTION, InmetAlert, parseInmetAlerts, SEVERITY_LABEL, SEVERITY_RANK } from './inmet-alerts';

// Alertas de clima: avisos meteorológicos oficiais do INMET.
// 1. Importação agendada (cron) da lista de avisos ativos para WeatherAlert (tabela GLOBAL: aviso público;
//    por isso o SQL bruto da importação não filtra organizationId).
// 2. Para cada organização: quais propriedades cada aviso ativo atinge (perímetro ou ponto dentro do
//    polígono; sem localização, município do cadastro na lista do aviso) -> WeatherAlertProperty.
// 3. Notificação à equipe (coordenação e técnicos) uma vez por aviso, e de novo se o grau subir.
// Falha do INMET não apaga nada: as telas continuam com os últimos avisos, com aviso de desatualizado.

export interface AlertImportResult {
  status: 'SUCCESS' | 'FAILED';
  alerts: number; // avisos ativos gravados
  skipped: number; // avisos fora do formato ou com polígono inválido
  organizations: number;
  notifications: number; // avisos notificados (somando as organizações)
  message: string;
}

const SOURCE = 'INMET';
const JOB_NAME = 'clima-alertas-inmet';
const MINUTE = 60_000;
const DAY = 86_400_000;
const IMPORT_LOG_DAYS = 30;

const MATCH_LABEL: Record<WeatherAlertMatch, string> = {
  PERIMETER: 'O perímetro demarcado está na área do aviso.',
  POINT: 'A localização da propriedade está na área do aviso.',
  MUNICIPALITY: 'O município do cadastro está na lista do aviso.',
  DEFAULT_MUNICIPALITY: 'A propriedade não tem localização nem município no cadastro: foi usado o município padrão.',
};

// Coluna "timestamp" (UTC) a partir de um Date, no SQL bruto (mesmo padrão do módulo geo).
const utc = (d: Date) => Prisma.sql`(${d.toISOString()}::timestamptz AT TIME ZONE 'UTC')`;

type ActiveAlert = Pick<WeatherAlert, 'id' | 'event' | 'severity' | 'startsAt' | 'endsAt' | 'geocodes' | 'risks'>;

@Injectable()
export class ClimaAlertsService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(ClimaAlertsService.name);
  private running: Promise<AlertImportResult> | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly tenancy: TenancyService,
    private readonly scheduler: SchedulerRegistry,
    private readonly notifications: NotificationsService,
    private readonly ibge: IbgeClient,
    @Inject(CLIMA_CONFIG) private readonly config: ClimaConfig,
    @Inject(CLIMA_FETCH) private readonly fetchFn: FetchLike,
  ) {}

  onApplicationBootstrap() {
    const cfg = this.config.alerts;
    if (!cfg.scheduleEnabled) return;
    const job = CronJob.from({
      cronTime: cfg.cron,
      timeZone: this.config.timezone,
      onTick: () => this.runBackground('agendada', () => this.importNow('agendada')),
    });
    this.scheduler.addCronJob(JOB_NAME, job);
    job.start();
    this.logger.log(JSON.stringify({ event: 'clima_alerts_schedule', cron: cfg.cron, timezone: this.config.timezone }));
    if (cfg.importOnStart) void this.runBackground('na inicialização', () => this.importIfOld());
  }

  onModuleDestroy() {
    if (this.scheduler.doesExist('cron', JOB_NAME)) this.scheduler.deleteCronJob(JOB_NAME);
  }

  // Falhas no trabalho em segundo plano devem ser observadas sem derrubar a API.
  private async runBackground(trigger: string, task: () => Promise<unknown>) {
    try {
      await task();
    } catch (e) {
      this.logger.error(JSON.stringify({
        event: 'clima_alerts_background_failed', trigger, error: (e as Error)?.message,
        message: 'Falha na consulta automática dos avisos do INMET. Verifique o banco e as migrações.',
      }));
    }
  }

  private async importIfOld() {
    const last = await this.lastSuccess();
    if (!last || Date.now() - last.startedAt.getTime() > 30 * MINUTE) await this.importNow('na inicialização');
  }

  // Uma importação por vez: chamadas durante uma em andamento recebem o resultado dela.
  importNow(trigger: string): Promise<AlertImportResult> {
    if (!this.running) this.running = this.run(trigger).finally(() => (this.running = null));
    return this.running;
  }

  private async run(trigger: string): Promise<AlertImportResult> {
    const startedAt = new Date();
    const url = `${this.config.inmetBaseUrl}/avisos/ativos`;
    let parsed: ReturnType<typeof parseInmetAlerts>;
    try {
      const json = await fetchJson(this.fetchFn, url, { source: SOURCE, timeoutMs: this.config.alerts.timeoutMs, retryDelaysMs: this.config.retryDelaysMs }, this.logger);
      parsed = parseInmetAlerts(json);
    } catch (e) {
      const message = e instanceof ExternalSourceError ? e.message : 'Falha ao consultar os avisos do INMET.';
      await this.prisma.weatherAlertImport.create({ data: { source: SOURCE, status: 'FAILED', error: message, startedAt, finishedAt: new Date() } });
      this.logger.warn(JSON.stringify({ event: 'clima_alerts_import', trigger, status: 'FAILED', error: message }));
      return { status: 'FAILED', alerts: 0, skipped: 0, organizations: 0, notifications: 0, message };
    }

    const now = new Date();
    let stored = 0;
    let skipped = parsed.skipped;
    for (const alert of parsed.alerts) {
      try {
        await this.upsert(alert, now);
        stored++;
      } catch (e) {
        skipped++;
        this.logger.warn(JSON.stringify({ event: 'clima_alert_rejected', externalId: alert.externalId, error: (e as Error)?.message?.slice(0, 300) }));
      }
    }
    // Saiu da lista antes do fim previsto: encerrado (ou cancelado) pelo INMET.
    const listed = parsed.alerts.map((a) => a.externalId);
    await this.prisma.$executeRaw`
      UPDATE "WeatherAlert" SET "endedAt" = ${utc(now)}, "updatedAt" = ${utc(now)}
      WHERE source = ${SOURCE} AND "endedAt" IS NULL AND "endsAt" > ${utc(now)} AND NOT ("externalId" = ANY(${listed}::text[]))`;
    await this.cleanup(now);
    await this.prisma.weatherAlertImport.create({ data: { source: SOURCE, status: 'SUCCESS', alerts: stored, startedAt, finishedAt: new Date() } });

    const organizations = await this.prisma.organization.findMany({ where: { active: true }, select: { id: true } });
    let notifications = 0;
    for (const org of organizations) {
      try {
        notifications += await this.tenancy.run({ organizationId: org.id }, () => this.matchOrganization(org.id, now));
      } catch (e) {
        this.logger.error(JSON.stringify({ event: 'clima_alerts_match_failed', organizationId: org.id, error: (e as Error)?.message?.slice(0, 300) }));
      }
    }
    const result: AlertImportResult = {
      status: 'SUCCESS',
      alerts: stored,
      skipped,
      organizations: organizations.length,
      notifications,
      message: `${stored} aviso(s) ativo(s) do INMET.`,
    };
    this.logger.log(JSON.stringify({ event: 'clima_alerts_import', trigger, ...result }));
    return result;
  }

  // Grava ou atualiza o aviso. A reemissão (sequência maior) substitui; uma sequência antiga não sobrescreve.
  // O polígono é corrigido pelo PostGIS (ST_MakeValid) e guardado como MultiPolygon.
  private upsert(a: InmetAlert, now: Date) {
    return this.prisma.$executeRaw`
      INSERT INTO "WeatherAlert" (id, source, "externalId", sequence, code, event, severity, color, "startsAt", "endsAt",
        risks, instructions, states, geocodes, geom, "lastSeenAt", "endedAt", "createdAt", "updatedAt")
      VALUES (${randomUUID()}, ${SOURCE}, ${a.externalId}, ${a.sequence}, ${a.code}, ${a.event}, ${a.severity}::"WeatherAlertSeverity", ${a.color},
        ${utc(a.startsAt)}, ${utc(a.endsAt)}, ${a.risks}::text[], ${a.instructions}::text[], ${a.states}, ${a.geocodes}::text[],
        ST_Multi(ST_CollectionExtract(ST_MakeValid(ST_SetSRID(ST_GeomFromGeoJSON(${a.geometry}::text), 4326)), 3)),
        ${utc(now)}, NULL, ${utc(now)}, ${utc(now)})
      ON CONFLICT (source, "externalId") DO UPDATE SET
        sequence = EXCLUDED.sequence, code = EXCLUDED.code, event = EXCLUDED.event, severity = EXCLUDED.severity,
        color = EXCLUDED.color, "startsAt" = EXCLUDED."startsAt", "endsAt" = EXCLUDED."endsAt", risks = EXCLUDED.risks,
        instructions = EXCLUDED.instructions, states = EXCLUDED.states, geocodes = EXCLUDED.geocodes, geom = EXCLUDED.geom,
        "lastSeenAt" = EXCLUDED."lastSeenAt", "endedAt" = NULL, "updatedAt" = EXCLUDED."updatedAt"
      WHERE EXCLUDED.sequence >= "WeatherAlert".sequence`;
  }

  private async cleanup(now: Date) {
    const before = new Date(now.getTime() - this.config.alerts.retentionDays * DAY);
    await this.prisma.$executeRaw`DELETE FROM "WeatherAlert" WHERE COALESCE("endedAt", "endsAt") < ${utc(before)}`;
    await this.prisma.weatherAlertImport.deleteMany({ where: { startedAt: { lt: new Date(now.getTime() - IMPORT_LOG_DAYS * DAY) } } });
  }

  // Recalcula as propriedades atingidas pelos avisos ativos e notifica. Roda no contexto da organização.
  // Devolve quantos avisos foram notificados.
  private async matchOrganization(organizationId: string, now: Date): Promise<number> {
    const active: ActiveAlert[] = await this.prisma.weatherAlert.findMany({
      where: { source: SOURCE, endedAt: null, endsAt: { gt: now } },
      select: { id: true, event: true, severity: true, startsAt: true, endsAt: true, geocodes: true, risks: true },
    });
    if (!active.length) return 0;
    const ids = active.map((a) => a.id);

    // Com localização: perímetro demarcado (o ativo) ou, sem ele, o ponto lat/lng da propriedade.
    const spatial = await this.prisma.$queryRaw<{ alertId: string; propertyId: string; matchedBy: 'PERIMETER' | 'POINT' }[]>`
      WITH loc AS (
        SELECT p.id,
          (SELECT f.geom FROM "PropertyFeature" f
            WHERE f."propertyId" = p.id AND f."organizationId" = p."organizationId" AND f.type = 'PERIMETER' AND f."deletedAt" IS NULL
            ORDER BY f."updatedAt" DESC LIMIT 1) AS perimeter,
          CASE WHEN p.latitude IS NOT NULL AND p.longitude IS NOT NULL
            THEN ST_SetSRID(ST_MakePoint(p.longitude, p.latitude), 4326) END AS point
        FROM "Property" p
        WHERE p."organizationId" = ${organizationId} AND p."deletedAt" IS NULL
      )
      SELECT a.id AS "alertId", loc.id AS "propertyId",
        CASE WHEN loc.perimeter IS NOT NULL THEN 'PERIMETER' ELSE 'POINT' END AS "matchedBy"
      FROM loc
      JOIN "WeatherAlert" a ON a.id = ANY(${ids}::text[]) AND ST_Intersects(a.geom, COALESCE(loc.perimeter, loc.point))
      WHERE COALESCE(loc.perimeter, loc.point) IS NOT NULL`;

    // Sem localização: município do cadastro (IBGE) na lista do aviso; sem cidade/UF, o município padrão.
    const unlocated = await this.prisma.$queryRaw<{ id: string; city: string | null; state: string | null }[]>`
      SELECT p.id, p.city, p.state FROM "Property" p
      WHERE p."organizationId" = ${organizationId} AND p."deletedAt" IS NULL
        AND (p.latitude IS NULL OR p.longitude IS NULL)
        AND NOT EXISTS (SELECT 1 FROM "PropertyFeature" f
          WHERE f."propertyId" = p.id AND f."organizationId" = p."organizationId" AND f.type = 'PERIMETER' AND f."deletedAt" IS NULL)`;

    const desired = new Map<string, { alertId: string; propertyId: string; matchedBy: WeatherAlertMatch }>();
    const key = (alertId: string, propertyId: string) => `${alertId}:${propertyId}`;
    for (const m of spatial) desired.set(key(m.alertId, m.propertyId), m);

    // IBGE fora do ar: não dá para saber; as ligações já gravadas dessas propriedades ficam como estão.
    const unknown = new Set<string>();
    const resolved = new Map<string, Promise<{ code: string; by: WeatherAlertMatch } | null | 'unknown'>>();
    const municipalityOf = (city: string | null, state: string | null) => {
      const k = `${city ?? ''}|${state ?? ''}`;
      let p = resolved.get(k);
      if (!p) {
        p = this.resolveMunicipality(city, state);
        resolved.set(k, p);
      }
      return p;
    };
    for (const p of unlocated) {
      const m = await municipalityOf(p.city, p.state);
      if (m === 'unknown') {
        unknown.add(p.id);
        continue;
      }
      if (!m) continue;
      for (const a of active) if (a.geocodes.includes(m.code)) desired.set(key(a.id, p.id), { alertId: a.id, propertyId: p.id, matchedBy: m.by });
    }

    const existing = await this.prisma.weatherAlertProperty.findMany({
      where: { alertId: { in: ids } },
      select: { id: true, alertId: true, propertyId: true, matchedBy: true },
    });
    const existingByKey = new Map(existing.map((e) => [key(e.alertId, e.propertyId), e]));
    const toDelete = existing.filter((e) => !desired.has(key(e.alertId, e.propertyId)) && !unknown.has(e.propertyId)).map((e) => e.id);
    const toCreate = [...desired.entries()].filter(([k]) => !existingByKey.has(k)).map(([, v]) => v);
    const toUpdate = [...desired.entries()]
      .map(([k, v]) => ({ row: existingByKey.get(k), matchedBy: v.matchedBy }))
      .filter((u) => u.row && u.row.matchedBy !== u.matchedBy);
    if (toDelete.length) await this.prisma.weatherAlertProperty.deleteMany({ where: { id: { in: toDelete } } });
    if (toCreate.length) await this.prisma.weatherAlertProperty.createMany({ data: toCreate.map((c) => ({ ...c, organizationId })), skipDuplicates: true });
    for (const u of toUpdate) await this.prisma.weatherAlertProperty.update({ where: { id: u.row!.id }, data: { matchedBy: u.matchedBy } });

    // Contagem final (inclui as ligações mantidas por IBGE fora do ar).
    const counts = new Map<string, number>();
    for (const e of existing) if (!toDelete.includes(e.id)) counts.set(e.alertId, (counts.get(e.alertId) ?? 0) + 1);
    for (const c of toCreate) counts.set(c.alertId, (counts.get(c.alertId) ?? 0) + 1);
    return this.notify(organizationId, active, counts);
  }

  private async resolveMunicipality(city: string | null, state: string | null): Promise<{ code: string; by: WeatherAlertMatch } | null | 'unknown'> {
    if (city?.trim() && state?.trim()) {
      try {
        const found = await this.ibge.resolve(city, state);
        if (found) return { code: found.ibgeCode, by: 'MUNICIPALITY' };
      } catch {
        return 'unknown';
      }
    }
    // Sem cidade/UF (ou nome não encontrado no IBGE): o município padrão, como na previsão do tempo.
    const fallback = this.config.defaultMunicipality;
    return fallback ? { code: fallback.ibgeCode, by: 'DEFAULT_MUNICIPALITY' } : null;
  }

  // Uma notificação por aviso que atinge a organização; de novo só se uma reemissão subir o grau.
  private async notify(organizationId: string, active: ActiveAlert[], counts: Map<string, number>): Promise<number> {
    const min = SEVERITY_RANK[this.config.alerts.notifyMinSeverity];
    const candidates = active.filter((a) => (counts.get(a.id) ?? 0) > 0 && SEVERITY_RANK[a.severity] >= min);
    if (!candidates.length) return 0;
    const notices = await this.prisma.weatherAlertNotice.findMany({ where: { alertId: { in: candidates.map((a) => a.id) } } });
    const noticeByAlert = new Map(notices.map((n) => [n.alertId, n]));
    let sent = 0;
    for (const a of candidates) {
      const notice = noticeByAlert.get(a.id);
      if (notice && SEVERITY_RANK[a.severity] <= SEVERITY_RANK[notice.severity]) continue;
      // Marca antes de notificar: com duas importações ao mesmo tempo, só uma avisa.
      try {
        if (notice) {
          const { count } = await this.prisma.weatherAlertNotice.updateMany({
            where: { id: notice.id, severity: notice.severity },
            data: { severity: a.severity, notifiedAt: new Date() },
          });
          if (!count) continue;
        } else {
          await this.prisma.weatherAlertNotice.create({ data: { organizationId, alertId: a.id, severity: a.severity } });
        }
      } catch (e) {
        if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') continue;
        throw e;
      }
      const n = counts.get(a.id) ?? 0;
      const label = SEVERITY_LABEL[a.severity];
      await this.notifications.notifyTeam({
        type: 'WEATHER_ALERT',
        title: `${notice ? 'Aviso do INMET agravado' : 'Aviso do INMET'}: ${a.event} (${label})`,
        body: `Atinge ${n} ${n === 1 ? 'propriedade' : 'propriedades'}, ${this.period(a.startsAt, a.endsAt)}.${a.risks[0] ? ` ${a.risks[0]}` : ''}`.slice(0, 500),
        href: `/clima/avisos/${a.id}`,
      });
      sent++;
    }
    return sent;
  }

  // ---------------------------------------------------------------------------------------------
  // Consultas (telas)
  // ---------------------------------------------------------------------------------------------

  // Avisos ativos que atingem propriedades da organização, do grau mais alto para o mais baixo.
  async overview() {
    const now = new Date();
    const groups = await this.prisma.weatherAlertProperty.groupBy({
      by: ['alertId'],
      where: { alert: { endedAt: null, endsAt: { gt: now } }, property: { deletedAt: null } },
      _count: { _all: true },
    });
    const countByAlert = new Map(groups.map((g) => [g.alertId, g._count._all]));
    const alerts = groups.length
      ? await this.prisma.weatherAlert.findMany({ where: { id: { in: [...countByAlert.keys()] } }, orderBy: [{ severity: 'desc' }, { startsAt: 'asc' }] })
      : [];
    return {
      ...(await this.freshness(now)),
      alerts: alerts.map((a) => ({ ...this.view(a, now), propertyCount: countByAlert.get(a.id) ?? 0 })),
    };
  }

  // Detalhe do aviso: área (GeoJSON) e propriedades atingidas da organização (paginado).
  async detail(id: string, page = 1, pageSize = 20) {
    const now = new Date();
    const alert = await this.prisma.weatherAlert.findUnique({ where: { id } });
    if (!alert) throw new NotFoundException('Aviso não encontrado.');
    const where: Prisma.WeatherAlertPropertyWhereInput = { alertId: id, property: { deletedAt: null } };
    const [rows, total, [geo]] = await Promise.all([
      this.prisma.weatherAlertProperty.findMany({
        where,
        orderBy: { property: { name: 'asc' } },
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: { property: { select: { id: true, name: true, locality: true, producer: { select: { id: true, name: true } } } } },
      }),
      this.prisma.weatherAlertProperty.count({ where }),
      this.prisma.$queryRaw<{ geometry: unknown }[]>`SELECT ST_AsGeoJSON(geom, 5)::json AS geometry FROM "WeatherAlert" WHERE id = ${id}`,
    ]);
    return {
      ...(await this.freshness(now)),
      alert: { ...this.view(alert, now), geocodeCount: alert.geocodes.length, states: alert.states, geometry: geo?.geometry ?? null },
      properties: {
        items: rows.map((r) => ({ ...r.property, matchedBy: r.matchedBy, matchedByLabel: MATCH_LABEL[r.matchedBy] })),
        total,
        page,
        pageSize,
      },
    };
  }

  // Avisos ativos que atingem uma propriedade.
  async forProperty(propertyId: string) {
    const now = new Date();
    const property = await this.prisma.property.findUnique({ where: { id: propertyId }, select: { id: true, name: true, deletedAt: true } });
    if (!property || property.deletedAt) throw new NotFoundException('Propriedade não encontrada.');
    const rows = await this.prisma.weatherAlertProperty.findMany({
      where: { propertyId, alert: { endedAt: null, endsAt: { gt: now } } },
      include: { alert: true },
      orderBy: [{ alert: { severity: 'desc' } }, { alert: { startsAt: 'asc' } }],
    });
    return {
      ...(await this.freshness(now)),
      property: { id: property.id, name: property.name },
      alerts: rows.map((r) => ({ ...this.view(r.alert, now), matchedBy: r.matchedBy, matchedByLabel: MATCH_LABEL[r.matchedBy] })),
    };
  }

  private lastSuccess() {
    return this.prisma.weatherAlertImport.findFirst({ where: { source: SOURCE, status: 'SUCCESS' }, orderBy: { startedAt: 'desc' } });
  }

  // Data do dado e aviso de desatualizado, como na previsão do tempo.
  private async freshness(now: Date) {
    const last = await this.lastSuccess();
    const stale = !last || now.getTime() - last.startedAt.getTime() > this.config.alerts.staleMinutes * MINUTE;
    let warning: string | null = null;
    if (!last) warning = 'Os avisos do INMET ainda não foram consultados.';
    else if (stale) warning = `Avisos desatualizados: o INMET não responde desde ${this.when(last.startedAt)}. Os avisos podem ter mudado.`;
    return { source: SOURCE, sourceLabel: 'INMET', attribution: ALERT_ATTRIBUTION, fetchedAt: last?.startedAt ?? null, stale, warning };
  }

  private view(a: WeatherAlert, now: Date) {
    return {
      id: a.id,
      event: a.event,
      severity: a.severity,
      severityLabel: SEVERITY_LABEL[a.severity],
      color: a.color,
      startsAt: a.startsAt,
      endsAt: a.endsAt,
      period: this.period(a.startsAt, a.endsAt),
      active: !a.endedAt && a.endsAt > now,
      started: a.startsAt <= now,
      risks: a.risks,
      instructions: a.instructions,
      code: a.code,
      sequence: a.sequence,
      updatedAt: a.updatedAt,
    };
  }

  private when(d: Date) {
    return d.toLocaleString('pt-BR', { timeZone: this.config.timezone, dateStyle: 'short', timeStyle: 'short' });
  }

  // "de 16/12 12:00 a 16/12 23:59" (fuso do município).
  private period(start: Date, end: Date) {
    const fmt = (d: Date) => d.toLocaleString('pt-BR', { timeZone: this.config.timezone, day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).replace(',', '');
    return `de ${fmt(start)} a ${fmt(end)}`;
  }
}
