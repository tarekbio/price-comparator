export type PhoneSummary = {
  slug: string; brand: string; model: string; network: string | null; ram: number | null; storage: number | null;
  lowest: number | null; highest: number | null; shops: number; lowestShop: string | null;
};
export type Offer = {
  shop: string; shop_name: string; ram: number | null; storage: number; colour: string; title: string;
  price: number | null; old_price: number | null; stock: string; url: string | null; matched_by: string | null; fetched_at: string;
};
export type Seen = { shop: string; shop_name: string; title: string; price: number | null; stock: string | null; outcome: string; url?: string | null };
export type PhoneDetail = PhoneSummary & { offers: Offer[]; outOfStock: Seen[] };
export type Flag = { kind: string; host: string; path?: string };
export type Run = {
  id: number; startedAt: string; finishedAt: string; status: string; reason: string | null;
  summary: { listings: number; offersWritten: number; shops: { slug: string; pages: number; listings: number; flags: Flag[] }[] };
  notWritten: Seen[];
};

export async function getJson<T>(path: string): Promise<T> {
  const res = await fetch(path);
  if (!res.ok) throw new Error(`${res.status}`);
  return res.json() as Promise<T>;
}
