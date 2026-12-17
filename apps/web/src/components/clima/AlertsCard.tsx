'use client';

// Alertas de clima da propriedade (avisos oficiais do INMET que atingem a propriedade).
// Completo no mapa da propriedade; compacto no painel lateral do mapa territorial.
// Mostra sempre a fonte, a data/hora da consulta e o crédito; se o INMET não responde, o aviso de desatualizado.

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { SectionTitle } from '@/components/property/FieldUI';
import { ApiError } from '@/lib/api';
import { alertSituation, formatFetchedAt, getPropertyAlerts, SEVERITY_BADGE, type PropertyAlerts } from '@/lib/clima';
import styles from './clima.module.css';

export function AlertsList({ propertyId, compact = false }: { propertyId: string; compact?: boolean }) {
  const [data, setData] = useState<PropertyAlerts | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    setData(null);
    setError(null);
    getPropertyAlerts(propertyId)
      .then((d) => alive && setData(d))
      .catch((e) => alive && setError(e instanceof ApiError ? e.message : 'Não foi possível carregar os alertas de clima.'));
    return () => {
      alive = false;
    };
  }, [propertyId]);

  if (error) return <p className={styles.staleNote} role="alert">{error}</p>;
  if (!data) return <p className="muted">Consultando os alertas…</p>;

  return (
    <div className={styles.alertsBody}>
      {data.warning && <p className={styles.staleNote}>{data.warning}</p>}
      {data.alerts.length === 0 ? (
        <p className="muted">Nenhum alerta do INMET para esta propriedade.</p>
      ) : (
        <ul className={styles.alertList}>
          {data.alerts.map((a) => (
            <li key={a.id} className={styles.alertRow}>
              <div className={styles.alertHead}>
                <span className={SEVERITY_BADGE[a.severity]}>{a.severityLabel}</span>
                <strong>{a.event}</strong>
                <span className={styles.meta}>{alertSituation(a)}, {a.period}</span>
              </div>
              {!compact && a.risks[0] && <p className={styles.alertText}>{a.risks[0]}</p>}
              {!compact && <p className={styles.meta}>{a.matchedByLabel}</p>}
              <Link href={`/clima/avisos/${a.id}`}>Ver o alerta</Link>
            </li>
          ))}
        </ul>
      )}
      <p className={styles.meta}>
        {data.fetchedAt ? <>Consulta de <span className="num">{formatFetchedAt(data.fetchedAt)}</span>. </> : null}
        {data.attribution}
      </p>
    </div>
  );
}

export function AlertsCard({ propertyId }: { propertyId: string }) {
  return (
    <section className={`card ${styles.alertsCard}`} aria-label="Alertas de clima">
      <SectionTitle actions={<Link href="/clima/avisos" className="btn btn-secondary btn-sm">Todos os alertas</Link>}>Alertas de clima</SectionTitle>
      <AlertsList propertyId={propertyId} />
    </section>
  );
}
