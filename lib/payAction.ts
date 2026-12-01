export type PayLink = { href: string; label: string; logo?: string; kind: "web" | "app" };
export type PayView = { qrText?: string; qrImage?: string; links: PayLink[] };

const IMG_KEY = /logo|icon|image|img|avatar|thumb/i;
const IMG_URL = /\.(png|jpe?g|svg|webp|gif)(\?|$)/i;
const LINK_KEYS = ["link", "deeplink", "deep_link", "url", "href"];
const NAME_KEYS = ["name", "description", "title", "label", "bank"];

const isUrl = (v: unknown): v is string => typeof v === "string" && /^[a-z][a-z0-9+.-]*:\/\//i.test(v);
const firstStr = (o: Record<string, unknown>, keys: string[]) =>
  keys.map((k) => o[k]).find((x): x is string => typeof x === "string" && x.length > 0);

// Wire-ийн next_action бүтэц operator-оос хамаарч өөр байж болох тул QR/холбоосыг уян хатан ялгана.
export function extractPay(next: unknown): PayView {
  const out: PayView = { links: [] };
  const addLink = (href: string, label?: string, logo?: string) => {
    if (IMG_URL.test(href)) return;
    out.links.push({
      href,
      label: label ?? "",
      logo: logo && isUrl(logo) ? logo : undefined,
      kind: /^https?:\/\//i.test(href) ? "web" : "app",
    });
  };
  const walk = (v: unknown, key = "") => {
    if (typeof v === "string") {
      const str: string = v;
      if (/^data:image\//.test(v) || (/^[A-Za-z0-9+/=]{200,}$/.test(v) && /qr.*(image|png)/i.test(key))) {
        out.qrImage ??= v.startsWith("data:") ? v : `data:image/png;base64,${v}`;
      } else if (isUrl(v)) {
        if (IMG_URL.test(v) && /qr/i.test(key)) out.qrImage ??= v;
        else if (!IMG_KEY.test(key)) addLink(v);
      } else if (/qr/i.test(key) && str.length > 20) out.qrText ??= str;
    } else if (Array.isArray(v)) v.forEach((x) => walk(x, key));
    else if (v && typeof v === "object") {
      const o = v as Record<string, unknown>;
      const href = LINK_KEYS.map((k) => o[k]).find(isUrl);
      if (href && !/qr/i.test(key)) {
        const logoKey = Object.keys(o).find((k) => IMG_KEY.test(k) && isUrl(o[k]));
        addLink(href, firstStr(o, NAME_KEYS), logoKey ? (o[logoKey] as string) : undefined);
        Object.entries(o).forEach(([k, x]) => {
          if (!LINK_KEYS.includes(k) && !NAME_KEYS.includes(k) && !IMG_KEY.test(k) && typeof x === "object") walk(x, k);
        });
      } else Object.entries(o).forEach(([k, x]) => walk(x, k));
    }
  };
  walk(next);
  const seen = new Set<string>();
  out.links = out.links.filter((l) => !seen.has(l.href) && !!seen.add(l.href));
  return out;
}
