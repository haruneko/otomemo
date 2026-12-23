// セクション画面の元に戻す／やり直す（docs/design.md 決定U4）。対象＝配置と小節数。
import { useEffect, useRef, useState } from "react";
import { emptyHistory, pushHistory, redoHistory, undoHistory, type History } from "./history";
import type { Edge } from "./formStrip";
import type { Child } from "./components/sectionLanes";

export type SectionSnap = { edges: Edge[]; bars: number };

export function sectionSnap(children: readonly Child[], bars: number): SectionSnap {
  const edges = children
    .map((c) => ({ childId: c.node.neta.id, position: c.position, ord: c.ord }))
    .sort((a, b) => a.ord - b.ord || a.position - b.position || a.childId.localeCompare(b.childId));
  return { edges, bars };
}
const same = (a: SectionSnap, b: SectionSnap) => JSON.stringify(a) === JSON.stringify(b);

// 現在→目標の差分。同じネタ・同じ位置で段（ord）だけ違うものは、置き直し（上書き）で直る。
export function diffEdges(now: readonly Edge[], target: readonly Edge[]): { place: Edge[]; remove: Edge[] } {
  const at = (l: readonly Edge[], e: Edge) => l.find((x) => x.childId === e.childId && Math.abs(x.position - e.position) < 1e-6);
  return {
    place: target.filter((e) => at(now, e)?.ord !== e.ord),
    remove: now.filter((e) => !at(target, e)),
  };
}

// アプリを開いている間、セクションごとに保持（部品へ潜ると画面が作り直されるため、画面の外に置く）。
type Entry = { hist: History<SectionSnap>; last: SectionSnap };
const store = new Map<string, Entry>();

/** current＝今の配置と小節数（読み込み前は null）。restore＝目標へ戻し、読み直した実際の姿を返す（やめた/読めない＝null）。 */
export function useSectionHistory(id: string, current: SectionSnap | null, restore: (target: SectionSnap) => Promise<SectionSnap | null>) {
  const [, refresh] = useState(0);
  const [busy, setBusy] = useState(false);
  const [report, setReport] = useState<string | null>(null);
  const applying = useRef(false);

  useEffect(() => {
    if (!current || applying.current) return;
    const e = store.get(id);
    if (e && same(e.last, current)) return;
    // この画面で最初に見た姿が前回と違う＝離れている間の変更なので、履歴を捨てて始め直す。
    const keep = e && seen.current === id;
    store.set(id, { hist: keep ? pushHistory(e.hist, e.last) : emptyHistory(), last: current });
    refresh((n) => n + 1);
  });
  // 上の effect より後に置く＝初回の比較が済んでから「見た」とする。
  const seen = useRef<string | null>(null);
  useEffect(() => {
    if (current) seen.current = id;
  });

  // 今の配置と噛み合う履歴だけを使う＝離れている間に変わった分を記録し直す前の一瞬に、古い履歴で戻さない。
  const known = store.get(id);
  const entry = current && known && same(known.last, current) ? known : undefined;

  async function step(move: typeof undoHistory) {
    const e = entry;
    const r = e && !applying.current ? move(e.hist, e.last) : null;
    if (!e || !r) return;
    applying.current = true;
    setBusy(true);
    setReport(null);
    try {
      const actual = await restore(r.value);
      if (!actual) return; // やめた・読めない＝履歴は動かさない
      if (same(actual, e.last)) {
        setReport("戻せませんでした。もう一度試してください");
        return;
      }
      store.set(id, { hist: r.history, last: actual });
      if (!same(actual, r.value)) setReport("一部は戻せませんでした（部品が削除されている場合など）");
    } finally {
      applying.current = false;
      setBusy(false);
    }
  }

  const hist = entry?.hist;
  return {
    undo: () => void step(undoHistory),
    redo: () => void step(redoHistory),
    canUndo: !busy && !!hist?.past.length,
    canRedo: !busy && !!hist?.future.length,
    report,
    clearReport: () => setReport(null),
  };
}
