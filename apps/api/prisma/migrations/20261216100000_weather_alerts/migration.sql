-- Módulo clima: avisos meteorológicos oficiais do INMET (alertas de clima).
-- WeatherAlert e WeatherAlertImport são GLOBAIS (aviso público, igual para todas as organizações);
-- WeatherAlertProperty e WeatherAlertNotice são por organização.
-- Parte gerada pelo Prisma (migrate diff) e parte manual (CHECK e RLS), no padrão de 20261118120000.
BEGIN;

-- CreateEnum
CREATE TYPE "WeatherAlertSeverity" AS ENUM ('POTENTIAL_DANGER', 'DANGER', 'GREAT_DANGER');

-- CreateEnum
CREATE TYPE "WeatherAlertMatch" AS ENUM ('PERIMETER', 'POINT', 'MUNICIPALITY', 'DEFAULT_MUNICIPALITY');

-- CreateTable
CREATE TABLE "WeatherAlert" (
    "id" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "externalId" TEXT NOT NULL,
    "sequence" INTEGER NOT NULL,
    "code" TEXT NOT NULL,
    "event" TEXT NOT NULL,
    "severity" "WeatherAlertSeverity" NOT NULL,
    "color" TEXT,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "risks" TEXT[],
    "instructions" TEXT[],
    "states" TEXT NOT NULL,
    "geocodes" TEXT[],
    "geom" geometry(MultiPolygon, 4326) NOT NULL,
    "lastSeenAt" TIMESTAMP(3) NOT NULL,
    "endedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WeatherAlert_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WeatherAlertImport" (
    "id" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "alerts" INTEGER NOT NULL DEFAULT 0,
    "error" TEXT,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),

    CONSTRAINT "WeatherAlertImport_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WeatherAlertProperty" (
    "organizationId" TEXT NOT NULL,
    "id" TEXT NOT NULL,
    "alertId" TEXT NOT NULL,
    "propertyId" TEXT NOT NULL,
    "matchedBy" "WeatherAlertMatch" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WeatherAlertProperty_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WeatherAlertNotice" (
    "organizationId" TEXT NOT NULL,
    "id" TEXT NOT NULL,
    "alertId" TEXT NOT NULL,
    "severity" "WeatherAlertSeverity" NOT NULL,
    "notifiedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WeatherAlertNotice_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "WeatherAlert_endsAt_idx" ON "WeatherAlert"("endsAt");

-- CreateIndex
CREATE INDEX "WeatherAlert_geom_idx" ON "WeatherAlert" USING GIST ("geom");

-- CreateIndex
CREATE UNIQUE INDEX "WeatherAlert_source_externalId_key" ON "WeatherAlert"("source", "externalId");

-- CreateIndex
CREATE INDEX "WeatherAlertImport_source_startedAt_idx" ON "WeatherAlertImport"("source", "startedAt");

-- CreateIndex
CREATE INDEX "WeatherAlertProperty_organizationId_alertId_idx" ON "WeatherAlertProperty"("organizationId", "alertId");

-- CreateIndex
CREATE INDEX "WeatherAlertProperty_propertyId_idx" ON "WeatherAlertProperty"("propertyId");

-- CreateIndex
CREATE UNIQUE INDEX "WeatherAlertProperty_alertId_propertyId_key" ON "WeatherAlertProperty"("alertId", "propertyId");

-- CreateIndex
CREATE UNIQUE INDEX "WeatherAlertNotice_organizationId_alertId_key" ON "WeatherAlertNotice"("organizationId", "alertId");

-- AddForeignKey
ALTER TABLE "WeatherAlertProperty" ADD CONSTRAINT "WeatherAlertProperty_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WeatherAlertProperty" ADD CONSTRAINT "WeatherAlertProperty_alertId_fkey" FOREIGN KEY ("alertId") REFERENCES "WeatherAlert"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WeatherAlertProperty" ADD CONSTRAINT "WeatherAlertProperty_propertyId_organizationId_fkey" FOREIGN KEY ("propertyId", "organizationId") REFERENCES "Property"("id", "organizationId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WeatherAlertNotice" ADD CONSTRAINT "WeatherAlertNotice_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WeatherAlertNotice" ADD CONSTRAINT "WeatherAlertNotice_alertId_fkey" FOREIGN KEY ("alertId") REFERENCES "WeatherAlert"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Polígono do aviso sempre válido e não vazio (a importação aplica ST_MakeValid antes de gravar).
ALTER TABLE "WeatherAlert" ADD CONSTRAINT "WeatherAlert_geom_valid" CHECK (ST_IsValid("geom") AND NOT ST_IsEmpty("geom"));
ALTER TABLE "WeatherAlert" ADD CONSTRAINT "WeatherAlert_period" CHECK ("endsAt" >= "startsAt");

-- RLS (defesa em profundidade; a API conecta como dona das tabelas).
-- WeatherAlertProperty e WeatherAlertNotice: mesmo padrão das tabelas por organização (20261118091000).
-- WeatherAlert: aviso público, leitura liberada para usuários autenticados; escrita só pela API.
-- WeatherAlertImport: registro interno da importação, sem acesso pelos papéis do Supabase.
ALTER TABLE public."WeatherAlert" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."WeatherAlertImport" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."WeatherAlertProperty" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."WeatherAlertNotice" ENABLE ROW LEVEL SECURITY;

DO $body$
DECLARE table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY['WeatherAlert', 'WeatherAlertImport', 'WeatherAlertProperty', 'WeatherAlertNotice'] LOOP
    EXECUTE format('REVOKE ALL PRIVILEGES ON TABLE public.%I FROM PUBLIC', table_name);
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
      EXECUTE format('REVOKE ALL PRIVILEGES ON TABLE public.%I FROM anon', table_name);
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
      EXECUTE format('REVOKE ALL PRIVILEGES ON TABLE public.%I FROM authenticated', table_name);
    END IF;
  END LOOP;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    CREATE POLICY public_read ON public."WeatherAlert" FOR SELECT TO authenticated USING (true);
    CREATE POLICY organization_read ON public."WeatherAlertProperty" FOR SELECT TO authenticated
      USING (app_private.has_organization_access("organizationId"));
    CREATE POLICY organization_read ON public."WeatherAlertNotice" FOR SELECT TO authenticated
      USING (app_private.has_organization_access("organizationId"));
  END IF;
END;
$body$;

COMMIT;
