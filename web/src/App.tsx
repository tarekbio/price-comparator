import { useI18n } from './i18n/context';
import { Home } from './pages/Home';
import { Phone } from './pages/Phone';
import { Run } from './pages/Run';
import { Link, usePath } from './router';

export function App() {
  const { t, lang, setLang } = useI18n();
  const path = usePath();
  const phone = path.match(/^\/phone\/([a-z0-9-]+)\/?$/);

  return (
    <div className={`app lang-${lang}`}>
      <header className="top">
        <Link to="/" className="brand">
          {t.appName}
        </Link>
        <nav>
          <Link to="/run">{t.runReport}</Link>
          <button type="button" onClick={() => setLang(lang === 'en' ? 'bn' : 'en')}>
            {t.language}
          </button>
        </nav>
      </header>
      <main>{phone ? <Phone slug={phone[1]} /> : path.startsWith('/run') ? <Run /> : <Home />}</main>
      <footer className="muted">{t.footer}</footer>
    </div>
  );
}
