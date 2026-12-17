'use client';

// Alerta de clima (aviso do INMET): é o destino da notificação do sino. Mostra grau, período, riscos e
// instruções do INMET, a área no mapa territorial e as propriedades atingidas (paginadas no servidor).
// Alerta que terminou ou foi encerrado pelo INMET continua abrindo, com a situação em destaque.

import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Pager } from '@/components/Pager';
import { FieldHeading, FieldLoading, fieldStyles as ui } from '@/components/property/FieldUI';
import styles from '@/components/clima/clima.module.css';
import geoStyles from '@/components/geo/geo.module.css';
import { ApiError } from '@/lib/api';
import { alertColor, alertSituation, formatFetchedAt, getAlert, SEVERITY_BADGE, type AlertDetail } from '@/lib/clima';
import { getTerritoryMap, type TerritoryMap } from '@/lib/geo';

const TerritoryMapView = dynamic(() => import('@/components/geo/TerritoryMapView'), {
  ssr: false,
  loading: () => <div className={geoStyles.mapLoading}>Carregando mapa…</div>,
});

const PAGE_SIZE = 20;
const EMPTY_MAP: TerritoryMap = { type: 'FeatureCollection', features: [], meta: { count: 0, withoutLocation: 0, truncated: false, limit: 0 } };

export default function AlertaDeClimaPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [page, setPage] = useState(1);
  const [data, setData] = useState<AlertDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [territory, setTerritory] = useState<TerritoryMap | null>(null);

  useEffect(() => {
    let alive = true;
    getAlert(id, page, PAGE_SIZE)
      .then((d) => alive && (setData(d), setError(null)))
      .catch((e) => alive && setError(e instanceof ApiError ? e.message : 'Não foi possível carregar o alerta.'));
    return () => {
      alive = false;
    };
  }, [id, page]);

  // Propriedades da organização no mapa, para ver quais ficam dentro da área do alerta.
  useEffect(() => {
    getTerritoryMap({}).then(setTerritory).catch(() => setTerritory(EMPTY_MAP));
  }, []);

  if (error) {
    return (
      <>
        <FieldHeading eyebrow="Alerta de clima" title="Alerta não encontrado" description="O alerta pode ter sido apagado depois de encerrado há mais de um ano." />
        <p className="alert" role="alert">{error}</p>
        <div className="table-actions"><Link href="/clima/avisos" className="btn btn-secondary">Todos os alertas</Link></div>
      </>
    );
  }
  if (!data) return <FieldLoading />;

  const a = data.alert;
  const situation = alertSituation(a);
  const props = data.properties;
  const pages = Math.max(1, Math.ceil(props.total / PAGE_SIZE));

  return (
    <>
      <FieldHeading
        eyebrow="Alerta de clima"
        title={a.event}
        description={<>Aviso do INMET, grau {a.severityLabel.toLowerCase()}, {a.period}.</>}
        actions={<Link href="/clima/avisos" className="btn btn-secondary">Todos os alertas</Link>}
      />

      {!a.active && (
        <p className={styles.staleNote} role="status">
          {situation === 'Encerrado pelo INMET'
            ? 'Este alerta foi encerrado pelo INMET antes do fim previsto e não vale mais. O INMET pode ter publicado outro alerta no lugar dele.'
            : 'Este alerta já terminou.'}
        </p>
      )}
      {data.warning && <p className={styles.staleNote}>{data.warning}</p>}

      <section className="card">
        <div className="card-head"><h2 className="card-title">Resumo</h2></div>
        <dl className={styles.alertFacts}>
          <dt>Grau</dt>
          <dd><span className={SEVERITY_BADGE[a.severity]}>{a.severityLabel}</span></dd>
          <dt>Situação</dt>
          <dd>{situation}</dd>
          <dt>Período</dt>
          <dd>{a.period}</dd>
          <dt>Estados</dt>
          <dd>{a.states.split(',').join(', ') || '—'}</dd>
          <dt>Municípios na lista do INMET</dt>
          <dd className="num">{a.geocodeCount.toLocaleString('pt-BR')}</dd>
          <dt>Propriedades atingidas</dt>
          <dd className="num">{props.total.toLocaleString('pt-BR')}</dd>
          <dt>Identificação no INMET</dt>
          <dd>
            <span className="num">{a.code}</span>
            {a.sequence > 1 && <> (reemitido {a.sequence - 1} {a.sequence === 2 ? 'vez' : 'vezes'})</>}
          </dd>
        </dl>
      </section>

      {(a.risks.length > 0 || a.instructions.length > 0) && (
        <section className="card">
          <div className="card-head"><h2 className="card-title">Riscos e instruções do INMET</h2></div>
          {a.risks.length > 0 && (
            <>
              <h3 className="section-bar">Riscos</h3>
              <ul className={styles.alertTexts}>{a.risks.map((r) => <li key={r}>{r}</li>)}</ul>
            </>
          )}
          {a.instructions.length > 0 && (
            <>
              <h3 className="section-bar">Instruções</h3>
              <ul className={styles.alertTexts}>{a.instructions.map((r) => <li key={r}>{r}</li>)}</ul>
            </>
          )}
        </section>
      )}

      {a.geometry && (
        <section className="card">
          <div className="card-head"><h2 className="card-title">Área do alerta</h2></div>
          <p className="muted">
            <span className={styles.swatch} style={{ background: alertColor(a) }} />
            Área do aviso do INMET, com as propriedades da organização que têm localização. Propriedades sem localização entram pelo município do cadastro.
          </p>
          {territory ? (
            <TerritoryMapView data={territory} height={420} alertAreas={[{ id: a.id, color: alertColor(a), geometry: a.geometry }]} />
          ) : (
            <FieldLoading />
          )}
        </section>
      )}

      <section className={`card ${ui.listCard}`}>
        <div className="card-head"><h2 className="card-title">Propriedades atingidas</h2></div>
        <div className="table-wrap">
          {props.total === 0 ? (
            <div className="empty">
              <strong>Nenhuma propriedade atingida</strong>
              Este alerta não atinge propriedades cadastradas pela organização.
            </div>
          ) : (
            <table className={`table ${ui.responsiveTable}`}>
              <thead>
                <tr>
                  <th>Propriedade</th>
                  <th>Produtor</th>
                  <th className="hide-sm">Como foi ligada ao alerta</th>
                </tr>
              </thead>
              <tbody>
                {props.items.map((p) => (
                  <tr key={p.id} className="clickable" onClick={() => router.push(`/propriedades/${p.id}/mapa`)}>
                    <td data-label="Propriedade">
                      <Link href={`/propriedades/${p.id}/mapa`} onClick={(e) => e.stopPropagation()}>
                        <span className={ui.person}><span>{p.name}<small>{p.locality}</small></span></span>
                      </Link>
                    </td>
                    <td data-label="Produtor">
                      <Link href={`/produtores/${p.producer.id}`} onClick={(e) => e.stopPropagation()}>{p.producer.name}</Link>
                    </td>
                    <td className="hide-sm" data-label="Como foi ligada ao alerta">{p.matchedByLabel}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {props.total > 0 && (
            <div className="table-foot">
              <Pager current={page} pages={pages} setPage={setPage} start={(page - 1) * PAGE_SIZE} shown={props.items.length} total={props.total} />
            </div>
          )}
        </div>
      </section>

      <p className="muted">
        {data.fetchedAt ? <>Última consulta ao INMET: <span className="num">{formatFetchedAt(data.fetchedAt)}</span>. </> : null}
        {data.attribution}
      </p>
    </>
  );
}
