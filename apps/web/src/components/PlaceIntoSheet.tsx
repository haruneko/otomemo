import { useEffect, useState } from "react";
import { api, type Neta } from "../api";
import { projectTagsOf } from "../project";
import { placeIntoExisting, placeIntoNewSection, slotFor, type Slot } from "../placeIntoSection";
import { resolveResumeTarget, resumeTitle } from "../resumeTarget";
import { lanesForKind } from "./sectionLanes";

const PAGE = 8;
type Info = { title: string; slot: Slot; parts: string };

// 部品の画面の「セクションに入れる」＝入れ先を選ぶシート（docs/design.md・2026-12-23）。
export function PlaceIntoSheet({ part, onPlaced, onClose }: { part: Neta; onPlaced: (section: Neta) => void; onClose: () => void }) {
  const [sections, setSections] = useState<Neta[] | null>(null);
  const [shown, setShown] = useState(PAGE);
  const [info, setInfo] = useState<Record<string, Info | "error">>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const partLabel = (kind: string) => lanesForKind("section").find((l) => l.kinds.includes(kind))?.label.replace(/\d$/, "") ?? kind;

  useEffect(() => {
    let live = true;
    const mine = projectTagsOf(part.tags);
    const same = (n: Neta) => (n.tags.some((t) => mine.includes(t)) ? 1 : 0);
    api
      .listNeta({ kind: "section", scope: "project", limit: 500 })
      .then((l) => live && setSections([...l].sort((a, b) => same(b) - same(a) || (b.updated ?? "").localeCompare(a.updated ?? ""))))
      .catch(() => { if (live) { setSections([]); setError("セクションの一覧を読めませんでした"); } });
    return () => { live = false; };
  }, [part]);

  // 見えている行だけ、中身（空いているか）と入っている曲の名前を読む。
  useEffect(() => {
    let live = true;
    for (const s of (sections ?? []).slice(0, shown)) {
      void Promise.all([api.getComposition(s.id), resolveResumeTarget(s)])
        .then(([comp, where]) => {
          if (!live) return;
          const kids = comp?.children ?? [];
          const parts = [...new Set(kids.map((c) => partLabel(c.node.neta.kind)))].join("・");
          setInfo((m) => ({ ...m, [s.id]: { title: resumeTitle(where), slot: slotFor(part, s, kids), parts } }));
        })
        .catch(() => live && setInfo((m) => ({ ...m, [s.id]: "error" })));
    }
    return () => { live = false; };
  }, [sections, shown, part]);

  async function run(op: () => Promise<Neta>) {
    if (busy) return; // 二度押しで二つ置かない
    setBusy(true);
    setError(null);
    try {
      onPlaced(await op());
    } catch {
      setError("入れられませんでした。もう一度試してください");
      setBusy(false);
    }
  }

  const status = (i: Info | "error" | undefined): string => {
    if (!i) return "…";
    if (i === "error") return "読めません";
    if (i.slot.ok) return "入れる ▸";
    return i.slot.reason === "meter" ? "拍子ちがい" : `${partLabel(part.kind)}あり`;
  };

  return (
    <>
      <div className="cm-sheet-backdrop" aria-hidden="true" onClick={onClose} />
      <div className="cm-sheet" role="dialog" aria-label="place-into-sheet">
        <div className="cm-sheet-head">
          <span className="sheet-grab" aria-hidden="true" />
          <b className="cm-sheet-title">セクションに入れる</b>
          <button type="button" className="sheet-close" aria-label="close-place-into" onClick={onClose}>✕</button>
        </div>
        <div className="cm-sheet-body">
          {error && <p role="alert" className="place-into-error">{error}</p>}
          <button type="button" className="primary place-into-new" aria-label="place-into-new" disabled={busy} onClick={() => void run(() => placeIntoNewSection(part))}>
            ＋ 新しいセクションを作って入れる
          </button>
          {!!sections?.length && <div className="cm-shelf-lab">最近のセクション</div>}
          {sections?.slice(0, shown).map((s) => {
            const i = info[s.id];
            const slot = i && i !== "error" ? i.slot : null;
            const sub = [s.meter, i && i !== "error" ? i.parts || "まだ空" : null].filter(Boolean).join(" · ");
            return (
              <button
                key={s.id}
                type="button"
                className="place-into-row"
                aria-label={`place-into-${s.id}`}
                disabled={busy || !slot?.ok}
                onClick={() => slot?.ok && void run(() => placeIntoExisting(part, s.id, slot.row))}
              >
                <span className="place-into-main">
                  <b>{i && i !== "error" ? i.title : s.title ?? "（無題）"}</b>
                  <small>{sub}</small>
                </span>
                <span className="place-into-status">{status(i)}</span>
              </button>
            );
          })}
          {sections && sections.length > shown && (
            <button type="button" className="place-into-more" onClick={() => setShown((n) => n + PAGE)}>もっと見る</button>
          )}
        </div>
      </div>
    </>
  );
}
