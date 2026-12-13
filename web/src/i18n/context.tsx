import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { bn } from './bn';
import { en, type Dict } from './en';

export type Lang = 'en' | 'bn';
const DICTS: Record<Lang, Dict> = { en, bn };

type I18n = { lang: Lang; t: Dict; setLang: (l: Lang) => void; money: (n: number) => string };
const Ctx = createContext<I18n | null>(null);

function initialLang(): Lang {
  const saved = typeof localStorage !== 'undefined' ? localStorage.getItem('lang') : null;
  if (saved === 'en' || saved === 'bn') return saved;
  return typeof navigator !== 'undefined' && navigator.language?.startsWith('bn') ? 'bn' : 'en';
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLang] = useState<Lang>(initialLang);
  useEffect(() => {
    localStorage.setItem('lang', lang);
    document.documentElement.lang = lang;
  }, [lang]);
  const value = useMemo<I18n>(() => {
    const fmt = new Intl.NumberFormat(lang === 'bn' ? 'bn-BD' : 'en-IN', { maximumFractionDigits: 0 });
    return { lang, t: DICTS[lang], setLang, money: (n: number) => `৳${fmt.format(n)}` };
  }, [lang]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useI18n(): I18n {
  const v = useContext(Ctx);
  if (!v) throw new Error('useI18n outside I18nProvider');
  return v;
}
