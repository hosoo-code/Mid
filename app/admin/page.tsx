"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/browser";
import { Check, Copy, LogOut, Plus, RefreshCw, Trash2 } from "lucide-react";

type Item = { id: string; code: string; amount: number; status: string; created_at: string };

const STATUS_LABEL: Record<string, string> = {
  active: "Идэвхтэй", pending: "Хүлээгдэж байна", paid: "Төлөгдсөн",
  used: "Ашигласан", expired: "Хугацаа дууссан", failed: "Амжилтгүй",
};

export default function Admin() {
  const [items, setItems] = useState<Item[]>([]);
  const [amount, setAmount] = useState("10000");
  const [count, setCount] = useState("1");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [toast, setToast] = useState("");
  const [copied, setCopied] = useState("");
  const router = useRouter();

  async function token() {
    const { data: { session } } = await createClient().auth.getSession();
    if (!session) { router.replace("/admin/login"); return ""; }
    return session.access_token;
  }

  async function load() {
    const t = await token(); if (!t) return;
    const r = await fetch("/api/admin/codes", { headers: { Authorization: `Bearer ${t}` } });
    if (r.ok) setItems((await r.json()).items);
  }
  useEffect(() => { load(); }, []);

  function showToast(text: string) {
    setToast(text);
    setTimeout(() => setToast(""), 2200);
  }

  async function generate(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setMsg("");
    const t = await token();
    const r = await fetch("/api/admin/codes", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${t}` },
      body: JSON.stringify({ amount: Number(amount), count: Number(count) }),
    });
    const d = await r.json();
    if (!r.ok) setMsg(d.error || "Алдаа");
    else { showToast(`${d.items.length} ID амжилттай үүслээ`); load(); }
    setBusy(false);
  }

  async function copy(code: string) {
    try { await navigator.clipboard.writeText(code); }
    catch {
      const ta = document.createElement("textarea");
      ta.value = code; document.body.appendChild(ta); ta.select();
      document.execCommand("copy"); document.body.removeChild(ta);
    }
    setCopied(code); showToast("Амжилттай хуулагдлаа ✓");
    setTimeout(() => setCopied(""), 1800);
  }

  async function remove(i: Item) {
    const warn = i.status === "paid" || i.status === "used"
      ? `${i.code} төлбөр хийгдсэн ID байна. Устгавал түүх алга болно. Устгах уу?`
      : `${i.code} устгах уу?`;
    if (!confirm(warn)) return;
    const t = await token();
    const r = await fetch("/api/admin/codes", {
      method: "DELETE",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${t}` },
      body: JSON.stringify({ id: i.id }),
    });
    if (r.ok) { setItems(prev => prev.filter(x => x.id !== i.id)); showToast("Устгагдлаа"); }
    else showToast((await r.json()).error || "Устгахад алдаа гарлаа");
  }

  async function logout() { await createClient().auth.signOut(); router.replace("/admin/login"); }

  const n = (s: string) => items.filter(i => i.status === s).length;
  const paid = items.filter(i => i.status === "paid" || i.status === "used");
  const revenue = paid.reduce((a, i) => a + Number(i.amount), 0);

  return (
    <main className="shell">
      <header className="top">
        <a className="brand" href="/">ID<span style={{ color: "#7da5ff" }}>PAY</span> <span className="pill">ADMIN</span></a>
        <button className="pill" onClick={logout}><LogOut size={14} style={{ verticalAlign: "middle" }} /> Гарах</button>
      </header>

      <section className="admin">
        <div className="adminHead">
          <div>
            <h1 style={{ margin: "0 0 6px", fontFamily: "Manrope" }}>Dashboard</h1>
            <span className="muted">ID болон төлбөрийн удирдлага</span>
          </div>
          <button className="pill" onClick={load}><RefreshCw size={14} style={{ verticalAlign: "middle" }} /> Шинэчлэх</button>
        </div>

        <div className="stats">
          <div className="stat"><span className="muted">Идэвхтэй</span><strong>{n("active")}</strong></div>
          <div className="stat"><span className="muted">Хүлээгдэж буй</span><strong>{n("pending")}</strong></div>
          <div className="stat"><span className="muted">Төлөгдсөн</span><strong>{paid.length}</strong></div>
          <div className="stat"><span className="muted">Орлого</span><strong>{revenue.toLocaleString("mn-MN")}₮</strong></div>
        </div>

        <div className="adminGrid">
          <form className="card panel" onSubmit={generate}>
            <h2>＋ Шинэ ID үүсгэх</h2>
            <label className="label">ТӨЛБӨРИЙН ДҮН (₮)</label>
            <input className="input" type="number" min="1" max="1000000000" step="1" value={amount} onChange={e => setAmount(e.target.value)} required />
            <label className="label" style={{ marginTop: 17 }}>ID ТОО ШИРХЭГ</label>
            <input className="input" type="number" min="1" max="100" value={count} onChange={e => setCount(e.target.value)} required />
            <button className="btn" disabled={busy}><Plus size={16} style={{ verticalAlign: "middle" }} /> {busy ? "Үүсгэж байна..." : "ID Generate"}</button>
            {msg && <p className="error">{msg}</p>}
          </form>

          <div className="card panel">
            <h2>Үүсгэсэн ID-ууд <span className="muted" style={{ fontSize: 14, fontWeight: 500 }}>({items.length})</span></h2>
            <div className="idList">
              {items.map(i => (
                <div className="idRow" key={i.id}>
                  <div className="idMain">
                    <div className="code">{i.code}</div>
                    <div className="idMeta">
                      <b>{Number(i.amount).toLocaleString("mn-MN")}₮</b>
                      <span className={`tag tag-${i.status}`}>{STATUS_LABEL[i.status] || i.status}</span>
                      <span className="muted">{new Date(i.created_at).toLocaleDateString("mn-MN")}</span>
                    </div>
                  </div>
                  <div className="idActions">
                    <button className={`iconBtn ${copied === i.code ? "ok" : ""}`} onClick={() => copy(i.code)} aria-label="Хуулах">
                      {copied === i.code ? <Check size={16} /> : <Copy size={16} />}
                    </button>
                    <button className="iconBtn danger" onClick={() => remove(i)} aria-label="Устгах"><Trash2 size={16} /></button>
                  </div>
                </div>
              ))}
              {!items.length && <p className="muted">Одоогоор ID үүсээгүй байна.</p>}
            </div>
          </div>
        </div>
      </section>

      {toast && <div className="toast">{toast}</div>}
    </main>
  );
}
