const API = "https://api.wire.mn";
import { randomUUID } from "crypto";
function auth() {
  const key = process.env.WIRE_SECRET_KEY;
  if (!key) throw new Error("WIRE_SECRET_KEY тохируулаагүй байна");
  return { Authorization: `Bearer ${key}`, "Content-Type": "application/json", "Idempotency-Key": randomUUID() };
}
export async function createWireCheckout(amount: number, code: string) {
  const intentRes = await fetch(`${API}/v1/payment_intents`, {
    method: "POST", headers: auth(),
    body: JSON.stringify({
      amount, currency: "MNT", description: `ID: ${code} | Дүн: ${amount.toLocaleString("en-US")}₮`,
      metadata: { access_code: code }
    })
  });
  const intent = await intentRes.json();
  if (!intentRes.ok) throw new Error(intent?.error?.message || "Wire PaymentIntent үүссэнгүй");
  const site = process.env.NEXT_PUBLIC_SITE_URL!;
  const checkoutRes = await fetch(`${API}/v1/checkout_sessions`, {
    method: "POST", headers: auth(),
    body: JSON.stringify({
      payment_intent: intent.id,
      success_url: `${site}/payment/result?code=${encodeURIComponent(code)}`,
      cancel_url: `${site}/?payment=cancelled`
    })
  });
  const checkout = await checkoutRes.json();
  if (!checkoutRes.ok) throw new Error(checkout?.error?.message || "Checkout үүссэнгүй");
  return { intentId: intent.id as string, checkoutUrl: checkout.url as string };
}
