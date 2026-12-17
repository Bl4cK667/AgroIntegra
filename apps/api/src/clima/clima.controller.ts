import { Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { Roles } from '../auth/roles.decorator';
import { ClimaAlertsService } from './clima-alerts.service';
import { AlertPropertiesQueryDto } from './clima.dto';
import { ClimaService } from './clima.service';

@ApiTags('clima')
@ApiBearerAuth()
@Controller('clima')
export class ClimaController {
  constructor(
    private readonly clima: ClimaService,
    private readonly alerts: ClimaAlertsService,
  ) {}

  @Get('properties/:propertyId')
  @ApiOperation({
    summary: 'Previsão do tempo para a propriedade.',
    description:
      'INMET pelo município do cadastro (até 5 dias; os primeiros por manhã, tarde e noite) e, quando ligado e a propriedade tem localização, ' +
      'Open-Meteo no ponto (até 16 dias, com chuva em mm). Cada previsão traz fonte, local, data/hora do dado e crédito. ' +
      'Se a fonte falhar, devolve o último valor válido com stale=true e aviso; sem nenhum valor guardado, 503.',
  })
  property(@Param('propertyId', ParseUUIDPipe) propertyId: string) {
    return this.clima.forProperty(propertyId);
  }

  @Get('properties/:propertyId/alerts')
  @ApiOperation({
    summary: 'Avisos meteorológicos do INMET ativos que atingem a propriedade.',
    description: 'Cada aviso traz grau, período, riscos, instruções e como a propriedade foi ligada a ele (perímetro, ponto ou município).',
  })
  propertyAlerts(@Param('propertyId', ParseUUIDPipe) propertyId: string) {
    return this.alerts.forProperty(propertyId);
  }

  @Get('municipalities/:ibgeCode')
  @ApiOperation({ summary: 'Previsão do INMET para um município (código IBGE de 7 dígitos).' })
  municipality(@Param('ibgeCode') ibgeCode: string) {
    return this.clima.forMunicipality(ibgeCode);
  }

  @Get('alerts')
  @ApiOperation({
    summary: 'Avisos meteorológicos do INMET ativos que atingem propriedades da organização.',
    description:
      'Do grau mais alto para o mais baixo, com o número de propriedades atingidas. Inclui fonte, crédito, data/hora da última consulta ' +
      'e stale=true com aviso quando o INMET não responde há mais de CLIMA_ALERTS_STALE_MINUTES.',
  })
  listAlerts() {
    return this.alerts.overview();
  }

  @Post('alerts/refresh')
  @HttpCode(200)
  @Roles(Role.COORDINATION)
  @ApiOperation({ summary: 'Consulta agora os avisos do INMET (só coordenação). Normalmente roda sozinho, a cada 30 minutos.' })
  refreshAlerts() {
    return this.alerts.importNow('manual');
  }

  @Get('alerts/:id')
  @ApiOperation({ summary: 'Detalhe de um aviso do INMET: área (GeoJSON) e propriedades atingidas da organização (paginado).' })
  alert(@Param('id', ParseUUIDPipe) id: string, @Query() q: AlertPropertiesQueryDto) {
    return this.alerts.detail(id, q.page, q.pageSize);
  }
}
