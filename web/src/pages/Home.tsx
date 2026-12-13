import { useMemo, useState } from 'react';
import type { PhoneSummary } from '../api';
import { useI18n } from '../i18n/context';
import { Link } from '../router';
import { useJson } from '../useJson';
import { PhoneArt } from '../PhoneArt';

export function Home() {
  const { t, money } = useI18n();
  const { data, error, loading } = useJson<PhoneSummary[]>('/api/phones');
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<'price' | 'name'>('price');

  const phones = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const list = (data || []).filter((p) => !needle || `${p.brand} ${p.model}`.toLowerCase().includes(needle));
    return list.sort((a, b) =>
      sort === 'name' ? `${a.brand} ${a.model}`.localeCompare(`${b.brand} ${b.model}`) : (a.lowest ?? Infinity) - (b.lowest ?? Infinity),
    );
  }, [data, q, sort]);

  return (
    <>
      <section className="hero">
        <p>{t.tagline}</p>
        <div className="controls">
          <input type="search" placeholder={t.search} aria-label={t.search} value={q} onChange={(e) => setQ(e.target.value)} />
          <select value={sort} onChange={(e) => setSort(e.target.value as 'price' | 'name')} aria-label="sort">
            <option value="price">{t.sortLowest}</option>
            <option value="name">{t.sortName}</option>
          </select>
        </div>
      </section>
      {loading && <p className="muted">{t.loading}</p>}
      {error && <p className="error">{t.failed}</p>}
      <ul className="grid">
        {phones.map((p, i) => (
          <li key={p.slug}>
            <Link to={`/phone/${p.slug}`} className="card">
              <PhoneArt brand={p.brand} eager={i < 4} />
              <span className="card-name">
                {p.brand} {p.model}
              </span>
              <span className="card-variant">
                {p.ram ? `${p.ram}/` : ''}
                {p.storage}GB{p.network ? ` · ${p.network.toUpperCase()}` : ''}
              </span>
              {p.lowest != null ? (
                <span className="card-price">
                  <small>{t.from}</small> {money(p.lowest)}
                  {p.lowestShop && (
                    <small>
                      {' '}
                      {t.at} {p.lowestShop}
                    </small>
                  )}
                </span>
              ) : (
                <span className="card-price muted">{t.noPrice}</span>
              )}
              <span className="card-meta">
                {t.shops(p.shops)}
                {p.lowest != null && p.highest != null && p.highest > p.lowest && <> · {t.save(money(p.highest - p.lowest))}</>}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
