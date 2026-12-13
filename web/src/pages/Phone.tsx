import type { PhoneDetail } from '../api';
import { useI18n } from '../i18n/context';
import { Link } from '../router';
import { useJson } from '../useJson';
import { PhoneArt } from '../PhoneArt';

export function Phone({ slug }: { slug: string }) {
  const { t, money } = useI18n();
  const { data: p, error, loading } = useJson<PhoneDetail>(`/api/phones/${slug}`);

  if (loading) return <p className="muted">{t.loading}</p>;
  if (error || !p) return <p className="error">{error === '404' ? t.notFound : t.failed}</p>;

  const priced = p.offers.filter((o) => o.price != null && o.stock === 'in_stock');
  const lowest = priced.length ? Math.min(...priced.map((o) => o.price as number)) : null;

  return (
    <article className="phone">
      <Link to="/" className="back">
        ← {t.back}
      </Link>
      <header className="phone-head">
        <PhoneArt brand={p.brand} eager />
        <div>
          <h1>
            {p.brand} {p.model}
          </h1>
          <p className="muted">
            {p.ram ? `${p.ram}GB RAM · ` : ''}
            {p.storage}GB{p.network ? ` · ${p.network.toUpperCase()}` : ''}
          </p>
          {lowest != null && (
            <p className="big-price">
              <small>{t.lowest}</small> {money(lowest)}
            </p>
          )}
        </div>
      </header>

      <h2>{t.offers}</h2>
      <table className="offers">
        <thead>
          <tr>
            <th>{t.shop}</th>
            <th>{t.variant}</th>
            <th>{t.price}</th>
            <th>{t.stock}</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {p.offers.map((o) => (
            <tr key={`${o.shop}-${o.storage}-${o.ram}-${o.colour}`} className={o.price != null && o.price === lowest ? 'best' : ''}>
              <td>
                <strong>{o.shop_name}</strong>
                <div className="tiny muted" title={o.title}>
                  {o.title}
                </div>
              </td>
              <td>
                {o.ram ? `${o.ram}/` : ''}
                {o.storage}GB{o.colour !== 'Default' ? ` · ${o.colour}` : ''}
              </td>
              <td>
                {o.price != null ? money(o.price) : <span className="muted">{t.callForPrice}</span>}
                {o.old_price != null && o.old_price > (o.price ?? 0) && (
                  <div className="tiny muted">
                    {t.was} <s>{money(o.old_price)}</s>
                  </div>
                )}
              </td>
              <td>{o.stock === 'coming_soon' ? t.comingSoon : t.inStock}</td>
              <td>
                {o.url && (
                  <a href={o.url} target="_blank" rel="noreferrer nofollow">
                    {t.visit}
                  </a>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {p.outOfStock.length > 0 && (
        <p className="muted">
          {t.outOfStockAt}: {p.outOfStock.map((s) => s.shop_name).join(', ')}
        </p>
      )}
    </article>
  );
}
