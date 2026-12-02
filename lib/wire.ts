import { randomUUID } from "crypto";

// Wire (app.wire.mn) – QPay. Урсгал: PaymentIntent үүсгэх → confirm → next_action (QR + банкны апп холбоосууд).
// Hosted checkout_sessions endpoint байхгүй (404) тул ашиглахгүй.
const API = process.env.WIRE_API_URL || "https://api.wire.mn";

export interface WireIntent {
  id: string;
  status: string; // requires_payment_method | requires_action | processing | succeeded | canceled | failed ...
  amount: number;
  currency: string;
  metadata?: Record<string, string>;
  next_action?: unknown;
}

export class WireError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

async function wire<T>(method: "GET" | "POST", path: string, body?: unknown, idemKey?: string): Promise<T> {
  const key = process.env.WIRE_SECRET_KEY;
  if (!key) throw new WireError("WIRE_SECRET_KEY тохируулаагүй байна", 500);
  const res = await fetch(API + path, {
    method,
    headers: {
      Authorization: `Bearer ${key}`,
      Accept: "application/json",
      ...(body ? { "Content-Type": "application/json" } : {}),
      ...(method === "POST" ? { "Idempotency-Key": idemKey || randomUUID() } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = (json as { error?: { message?: string } }).error;
    throw new WireError(err?.message || `Wire алдаа (${res.status})`, res.status);
  }
  return json as T;
}

export const wireCreateIntent = (amount: number, code: string, idemKey: string, note?: string) => {
  const ops = process.env.WIRE_OPERATORS?.split(",").map((s) => s.trim()).filter(Boolean);
  return wire<WireIntent>(
    "POST",
    "/v1/payment_intents",
    {
      amount, // бүтэн төгрөг: 10000 = 10,000₮
      currency: "MNT",
      description: `${note ? note + " " : (process.env.PAYMENT_DESCRIPTION || "IDPAY") + " "}${code}`,
      metadata: { access_code: code, ...(note ? { note } : {}) },
      ...(ops?.length ? { allowed_operators: ops } : {}),
    },
    idemKey
  );
};

export const wireConfirmIntent = (id: string, idemKey: string) =>
  wire<WireIntent>(
    "POST",
    `/v1/payment_intents/${encodeURIComponent(id)}/confirm`,
    process.env.NEXT_PUBLIC_SITE_URL ? { return_url: `${process.env.NEXT_PUBLIC_SITE_URL}/payment/result` } : {},
    idemKey
  );

export const wireGetIntent = (id: string) => wire<WireIntent>("GET", `/v1/payment_intents/${encodeURIComponent(id)}`);
