"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ImagePlus, Pencil, Sparkles, Trash2 } from "lucide-react";
import { api, confirmBox, haptic, putFile } from "@/lib/client";
import type { OverlayItem, OverlayLibrary, OverlayPosition } from "@/lib/types";
import type { Toast } from "./App";
import { Alert, Btn, Card, Empty, Field, Sheet, Skel, useBusy } from "./ui";
import st from "./Overlays.module.css";

const POSITIONS: { key: OverlayPosition; label: string }[] = [
  { key: "top-left", label: "Yuqori chap" }, { key: "top-right", label: "Yuqori o'ng" },
  { key: "bottom-left", label: "Pastki chap" }, { key: "bottom-right", label: "Pastki o'ng" },
];
const posLabel = (p: OverlayPosition) => POSITIONS.find((x) => x.key === p)?.label ?? p;
const PROMPT_EXAMPLE = "Yangi yil kayfiyati: matn va asosiy rasmlarni bezakdan uzoqroq joylashtir.\nAksent ranglarda oltin va qizil ishlat, lekin sahifa toza va oq qolsin.";

/**
 * Video ichidagi ko'rinish: oq sahifa, namuna sarlavha va rasm, pastda subtitr joyi va tanlangan burchakda bezak.
 * Kattalik - kadrning qisqa tomoniga nisbatan foiz (16:9 da balandlik, Shorts'da kenglik): sof CSS foizlari bilan.
 */
export function OverlayPreview({ url, position, size, portrait }: { url: string; position: OverlayPosition; size: number; portrait?: boolean }) {
  const w = portrait ? size : size * 0.5625;
  const [v, h] = position.split("-") as ["top" | "bottom", "left" | "right"];
  return (
    <div className={`${st.frame} ${portrait ? st.portrait : ""}`} aria-label={`Video ko'rinishi (${portrait ? "Shorts 9:16" : "16:9"})`} role="img">
      <div className={`${st.content} ${st["c-" + h]} ${st["c-" + v]}`}>
        <span className={st.kicker} />
        <span className={st.title} />
        <span className={st.title2} />
        <span className={st.pic} />
      </div>
      <div className={st.caption}><span /></div>
      {/* eslint-disable-next-line @next/next/no-img-element -- mahalliy blob yoki imzolangan havola */}
      {url ? <img className={st.ov} src={url} alt="" style={{ width: `${w}%`, [v]: 0, [h]: 0 }} draggable={false} /> : null}
    </div>
  );
}

type Draft = { id?: string; file?: File; localUrl: string; name: string; position: OverlayPosition; size: number; prompt: string };

/**
 * Video bezaklari (Sozlamalar → Shablonlar va musiqa → Bezaklar): har kanalning o'z bezaklari. Foydalanuvchi shaffof PNG/WebP yuklaydi,
 * shu yerning o'zida videoga qo'yib ko'radi (4 burchak, kattalik), 2-3 qatorlik prompt yozadi va saqlaydi. Mavzu oynasida bezak tanlanadi;
 * montajchi o'sha burchakni bo'sh qoldiradi. O'chirilsa - tayyorlanmagan mavzulardan ham olib tashlanadi.
 */
export default function Overlays({ toast, onCount, onChanged, active = true }: { toast: Toast; onCount?: (n: number) => void; onChanged?: () => void; active?: boolean }) {
  const [lib, setLib] = useState<OverlayLibrary | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const busy = useBusy((m) => toast(m, true));

  const load = useCallback(async () => {
    try { const l = await api<OverlayLibrary>("/api/overlays"); setLib(l); setErr(null); onCount?.(l.items.length); }
    catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
  }, [onCount]);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- bo'lim ochilganda serverdan o'qiladi
  useEffect(() => { if (active) void load(); }, [active, load]);

  const limits = lib?.limits ?? { min: 10, max: 60, default: 38, maxPerChannel: 12, promptMax: 600 };
  const full = (lib?.items.length ?? 0) >= limits.maxPerChannel;

  function openNew() { setDraft({ localUrl: "", name: "", position: "top-right", size: limits.default, prompt: "" }); }
  function openEdit(o: OverlayItem) { setDraft({ id: o.id, localUrl: o.url, name: o.name, position: o.position, size: o.size, prompt: o.prompt }); }
  function close() { if (draft?.file && draft.localUrl) URL.revokeObjectURL(draft.localUrl); setDraft(null); }

  async function remove(o: OverlayItem) {
    if (!(await confirmBox(`«${o.name}» o'chirilsinmi?\nRasm serverdan o'chiriladi va videosi hali tayyorlanmagan mavzular bezaksiz tayyorlanadi. Tayyor videolar o'zgarmaydi.`))) return;
    const r = await busy.run("rm:" + o.id, () => api<{ message: string }>("/api/overlays", { action: "delete", id: o.id }));
    if (r) { haptic.ok?.(); toast(r.message); await load(); onChanged?.(); }
  }

  async function save() {
    if (!draft) return;
    const d = draft;
    const r = await busy.run("save", async () => {
      if (d.id) return api<{ message: string }>("/api/overlays", { action: "update", id: d.id, name: d.name, position: d.position, size: d.size, prompt: d.prompt });
      if (!d.file) throw new Error("Avval rasm tanlang (PNG yoki WebP, shaffof fon bilan).");
      const prep = await api<{ path: string; uploadUrl: string }>("/api/overlays", { action: "prepare", filename: d.file.name, size: d.file.size });
      if (prep.uploadUrl) await putFile(prep.uploadUrl, d.file, () => {});
      return api<{ message: string }>("/api/overlays", { action: "create", path: prep.path, name: d.name, position: d.position, size: d.size, prompt: d.prompt });
    });
    if (r) { toast(r.message); close(); await load(); onChanged?.(); }
  }

  return (
    <div className={st.wrap}>
      <Card title="Video bezaklari" sub="Shaffof rasm videoning tanlangan burchagida butun video davomida turadi; kontent unga xalaqit bermaydi"
        action={<Btn size="sm" icon={ImagePlus} onClick={openNew} disabled={!lib || full}>Yangi bezak</Btn>}>
        {err ? <Alert>{err}</Alert> : null}
        {!lib && !err ? <div style={{ display: "grid", gap: 10 }}><Skel h={120} /><Skel h={120} /></div> : null}
        {lib && lib.items.length === 0 ? (
          <Empty icon={Sparkles} title="Hali bezak yo'q">Masalan, yangi yil bezagi: shaffof PNG yuklang, burchagini tanlang va mavzularda yoqing.</Empty>
        ) : null}
        <div className={st.list}>
          {lib?.items.map((o) => (
            <div key={o.id} className={st.item}>
              <OverlayPreview url={o.url} position={o.position} size={o.size} />
              <div className={st.meta}>
                <b>{o.name}</b>
                <span>{posLabel(o.position)} · {o.size}%</span>
                {o.prompt ? <span className={st.prompt}>{o.prompt}</span> : null}
              </div>
              <div className={st.acts}>
                <button type="button" className={st.icon} aria-label="Tahrirlash" onClick={() => openEdit(o)}><Pencil size={18} /></button>
                <button type="button" className={`${st.icon} ${st.danger}`} aria-label="O'chirish" disabled={busy.is("rm:" + o.id)} onClick={() => void remove(o)}><Trash2 size={18} /></button>
              </div>
            </div>
          ))}
        </div>
        {full ? <div className="hint">Bitta kanalda eng ko&apos;pi {limits.maxPerChannel} ta bezak.</div> : null}
      </Card>

      {draft ? (
        <Sheet title={draft.id ? "Bezakni tahrirlash" : "Yangi bezak"} sub="O'zgarishni shu yerning o'zida videoda ko'rasiz" onClose={close}
          footer={<Btn block loading={busy.is("save")} onClick={() => void save()} disabled={!draft.id && !draft.file}>{draft.id ? "Saqlash" : "Yuklash va saqlash"}</Btn>}>
          <Editor draft={draft} setDraft={setDraft} limits={limits} toast={toast} />
        </Sheet>
      ) : null}
    </div>
  );
}

function Editor({ draft, setDraft, limits, toast }: { draft: Draft; setDraft: (d: Draft) => void; limits: OverlayLibrary["limits"]; toast: Toast }) {
  const set = (p: Partial<Draft>) => setDraft({ ...draft, ...p });
  const promptLeft = limits.promptMax - draft.prompt.length;
  const fileNote = useMemo(() => (draft.file ? `${draft.file.name} · ${(draft.file.size / 1048576).toFixed(1)} MB` : ""), [draft.file]);

  function pick(f: File | undefined) {
    if (!f) return;
    if (!/\.(png|webp)$/i.test(f.name)) { toast("Bezak rasmi PNG yoki WebP bo'lsin (shaffof fon bilan).", true); return; }
    if (f.size > 10 * 1048576) { toast("Bezak rasmi 10 MB gacha bo'lsin.", true); return; }
    if (draft.file && draft.localUrl) URL.revokeObjectURL(draft.localUrl);
    set({ file: f, localUrl: URL.createObjectURL(f), name: draft.name || f.name.replace(/\.[^.]+$/, "").slice(0, 60) });
  }

  return (
    <div className={st.editor}>
      {!draft.id ? (
        <label className={st.drop}>
          <input type="file" accept="image/png,image/webp" onChange={(e) => pick(e.target.files?.[0])} />
          <ImagePlus size={20} />
          <span>{draft.file ? fileNote : "Rasm tanlang — PNG yoki WebP, foni shaffof"}</span>
        </label>
      ) : null}

      <div className={st.previews}>
        <OverlayPreview url={draft.localUrl} position={draft.position} size={draft.size} />
        <OverlayPreview url={draft.localUrl} position={draft.position} size={draft.size} portrait />
      </div>

      <Field label="Joylashuvi" hint={draft.position.startsWith("bottom") ? "Pastki burchakda subtitr yonida turadi — kichikroq kattalik tavsiya etiladi." : undefined}>
        <div className={st.corners} role="radiogroup" aria-label="Joylashuvi">
          {POSITIONS.map((p) => (
            <button key={p.key} type="button" role="radio" aria-checked={draft.position === p.key} className={st[p.key]} onClick={() => set({ position: p.key })}>
              <span className={st.dot} />{p.label}
            </button>
          ))}
        </div>
      </Field>

      <Field label="Kattaligi" right={`${draft.size}%`} hint="Kadrning qisqa tomoniga nisbatan: 16:9 va Shorts'da bir xil ko'rinadi.">
        <input className={st.range} type="range" min={limits.min} max={limits.max} step={1} value={draft.size} onChange={(e) => set({ size: Number(e.target.value) })} aria-label="Kattaligi" />
      </Field>

      <Field label="Nomi">
        <input className="inp" value={draft.name} maxLength={60} placeholder="Yangi yil 2027" onChange={(e) => set({ name: e.target.value })} />
      </Field>

      <Field label="Prompt (2-3 qator)" right={promptLeft < 120 ? String(promptLeft) : undefined}
        hint="Montajchiga qo'shimcha istak: kayfiyat, ranglar, nimaga e'tibor berish. Bezak burchagini bo'sh qoldirish avtomatik qo'shiladi.">
        <textarea className="inp" rows={3} maxLength={limits.promptMax} value={draft.prompt} placeholder={PROMPT_EXAMPLE} onChange={(e) => set({ prompt: e.target.value })} />
      </Field>
    </div>
  );
}
