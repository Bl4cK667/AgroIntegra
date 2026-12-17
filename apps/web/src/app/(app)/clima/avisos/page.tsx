'use client';

// Alertas de clima (módulo clima): avisos meteorológicos oficiais do INMET que atingem propriedades
// da organização. A API consulta o INMET a cada 30 minutos; a coordenação pode consultar na hora.

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { Toast } from '@/components/feedback/Toast';
import { Pager, usePager } from '@/components/Pager';
import { FieldHeading, FieldLoading, fieldStyles as ui } from '@/components/property/FieldUI';
import styles from '@/components/clima/clima.module.css';
import { ApiError } from '@/lib/api';
import { alertSituation, formatFetchedAt, getAlerts, refreshAlerts, SEVERITY_BADGE, type AlertsOverview } from '@/lib/clima';
import { useSession } from '@/lib/session';

export default function AlertasDeClimaPage() {
  const router = useRouter();
  const session = useSession();
  const [data, setData] = useState<AlertsOverview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [toast, setToast] = useState<{ message: string; tone: 'success' | 'error' } | null>(null);

  const load = useCallback(() => {
    getAlerts()
      .then((d) => (setData(d), setError(null)))
      .catch((e) => setError(e instanceof ApiError ? e.message : 'Não foi possível carregar os alertas de clima.'));
  }, []);
  useEffect(load, [load]);
  const pager = usePager(data?.alerts ?? []);

  async function refresh() {
    setRefreshing(true);
    try {
      const r = await refreshAlerts();
      setToast(
        r.status === 'SUCCESS'
          ? { message: `Consulta feita: ${r.message}`, tone: 'success' }
          : { message: `O INMET não respondeu: ${r.message} Os alertas guardados continuam na lista.`, tone: 'error' },
      );
      load();
    } catch (e) {
      setToast({ message: e instanceof ApiError ? e.message : 'Não foi possível consultar o INMET.', tone: 'error' });
    } finally {
      setRefreshing(false);
    }
  }

  return (
    <>
      <FieldHeading
        eyebrow="Território"
        title="Alertas de clima"
        description="Avisos meteorológicos oficiais do INMET que atingem propriedades atendidas: tempestade, chuvas intensas, onda de calor, baixa umidade e outros. A lista é atualizada a cada 30 minutos."
      />

      <section className={`card ${ui.listCard}`}>
        {error && <p className="alert" role="alert">{error}</p>}
        {!data && !error && <FieldLoading />}
        {data?.warning && <p className={styles.staleNote}>{data.warning}</p>}

        {data && (
          <div className="table-wrap">
            {data.alerts.length === 0 ? (
              <div className="empty">
                <strong>Nenhum alerta ativo</strong>
                Nenhum aviso do INMET atinge as propriedades cadastradas neste momento.
              </div>
            ) : (
              <table className={`table ${ui.responsiveTable}`}>
                <thead>
                  <tr>
                    <th>Grau</th>
                    <th>Evento</th>
                    <th>Situação</th>
                    <th className="hide-sm">Período</th>
                    <th className="right">Propriedades atingidas</th>
                  </tr>
                </thead>
                <tbody>
                  {pager.pageItems.map((a) => (
                    <tr key={a.id} className="clickable" onClick={() => router.push(`/clima/avisos/${a.id}`)}>
                      <td data-label="Grau"><span className={SEVERITY_BADGE[a.severity]}>{a.severityLabel}</span></td>
                      <td data-label="Evento">
                        <Link href={`/clima/avisos/${a.id}`} onClick={(e) => e.stopPropagation()}>{a.event}</Link>
                      </td>
                      <td data-label="Situação">{alertSituation(a)}</td>
                      <td className="hide-sm" data-label="Período">{a.period}</td>
                      <td className="right num" data-label="Propriedades atingidas">{a.propertyCount.toLocaleString('pt-BR')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {data.alerts.length > 0 && (
              <div className="table-foot">
                <Pager {...pager} shown={pager.pageItems.length} total={data.alerts.length} />
              </div>
            )}
          </div>
        )}

        {data && (
          <p className="muted">
            {data.fetchedAt ? <>Última consulta ao INMET: <span className="num">{formatFetchedAt(data.fetchedAt)}</span>. </> : null}
            {data.attribution}
          </p>
        )}
        <div className="table-actions">
          <Link href="/mapa" className="btn btn-secondary">Ver no mapa territorial</Link>
          {session?.role === 'COORDINATION' && (
            <button type="button" className="btn btn-primary" onClick={refresh} disabled={refreshing}>
              {refreshing ? 'Consultando o INMET…' : 'Consultar o INMET agora'}
            </button>
          )}
        </div>
      </section>
      <Toast message={toast?.message ?? null} tone={toast?.tone} onClose={() => setToast(null)} />
    </>
  );
}
