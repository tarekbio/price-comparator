import type { Run as RunT } from '../api';
import { useI18n } from '../i18n/context';
import { useJson } from '../useJson';

export function Run() {
  const { t, money } = useI18n();
  const { data: run, error, loading } = useJson<RunT>('/api/run');
  if (loading) return <p className="muted">{t.loading}</p>;
  if (error || !run) return <p className="error">{t.failed}</p>;
  const s = run.summary;
  const pages = s.shops.reduce((n, x) => n + x.pages, 0);
  const flags = s.shops.flatMap((x) => x.flags);

  return (
    <article className="run">
      <h1>{t.runTitle}</h1>
      <p className="muted">{t.runIntro}</p>
      <dl className="stats">
        <div>
          <dt>{t.status}</dt>
          <dd className={`status-${run.status}`}>
            {t.statuses[run.status] ?? run.status}
            {run.reason ? <small> ({run.reason})</small> : null}
          </dd>
        </div>
        <div>
          <dt>{t.pagesRead}</dt>
          <dd>{pages}</dd>
        </div>
        <div>
          <dt>{t.listingsRead}</dt>
          <dd>{s.listings}</dd>
        </div>
        <div>
          <dt>{t.offersWritten}</dt>
          <dd>{s.offersWritten}</dd>
        </div>
      </dl>

      {flags.length > 0 && (
        <>
          <h2>{t.flags}</h2>
          <ul className="flags">
            {flags.map((f, i) => (
              <li key={i}>
                <strong>{f.host}</strong> {f.path ? <code>{f.path}</code> : null} · {t.flagKinds[f.kind] ?? f.kind}
              </li>
            ))}
          </ul>
        </>
      )}

      <h2>{t.notWritten}</h2>
      <table className="offers">
        <thead>
          <tr>
            <th>{t.shop}</th>
            <th>Listing</th>
            <th>{t.price}</th>
            <th>{t.outcome}</th>
          </tr>
        </thead>
        <tbody>
          {run.notWritten.map((g, i) => (
            <tr key={i}>
              <td>{g.shop_name}</td>
              <td>{g.title}</td>
              <td>{g.price != null ? money(g.price) : '—'}</td>
              <td>{t.outcomes[g.outcome] ?? g.outcome}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </article>
  );
}
