import { describe, it, expect, vi, beforeEach } from "vitest";

const { getPlacements, getNeta } = vi.hoisted(() => ({ getPlacements: vi.fn(), getNeta: vi.fn() }));
vi.mock("../src/api", () => ({ api: { getPlacements, getNeta } }));

import { resolveResumeTarget } from "../src/resumeTarget";
import type { Neta } from "../src/api";

const mk = (id: string, kind: string, over: Partial<Neta> = {}): Neta => ({
  id, kind, title: id, text: null, content: null, key: null, mode: null, tempo: null,
  meter: null, bars: null, mood: null, tags: [], created: "", updated: "2026-07-10", ...over,
});

// 子id→親id[] と、全ネタを仕込む。
function world(netas: Neta[], parents: Record<string, string[]>) {
  getNeta.mockImplementation(async (id: string) => {
    const n = netas.find((x) => x.id === id);
    if (!n) throw new Error("not found");
    return n;
  });
  getPlacements.mockImplementation(async (id: string) => ({
    parents: (parents[id] ?? []).map((parentId) => ({ parentId, positions: [0] })),
    placementCount: (parents[id] ?? []).length,
  }));
}

describe("resolveResumeTarget（つづきからが開く先）", () => {
  beforeEach(() => { getPlacements.mockReset(); getNeta.mockReset(); });

  it("部品→入っているセクションを開き、曲名も添える", async () => {
    const m = mk("メロ", "melody"), s = mk("Cメロ", "section"), g = mk("星空", "song");
    world([m, s, g], { メロ: ["Cメロ"], Cメロ: ["星空"] });
    expect(await resolveResumeTarget(m)).toEqual({ open: s, song: g, touched: m });
  });
  it("曲に入っていないセクション／セクション自身／曲自身", async () => {
    const m = mk("m", "melody"), s = mk("s", "section"), g = mk("g", "song"), s2 = mk("s2", "section");
    world([m, s, g, s2], { m: ["s"], s2: ["g"] });
    expect(await resolveResumeTarget(m)).toEqual({ open: s, song: null, touched: m });
    expect(await resolveResumeTarget(s2)).toEqual({ open: s2, song: g, touched: s2 });
    expect(await resolveResumeTarget(g)).toEqual({ open: g, song: null, touched: g });
  });
  it("どこにも置かれていない・置き場所を読めない＝部品そのもの", async () => {
    const m = mk("m", "melody");
    world([m], { m: [] });
    expect((await resolveResumeTarget(m)).open).toBe(m);
    world([m], { m: ["消えた親"] });
    expect((await resolveResumeTarget(m)).open).toBe(m);
    getPlacements.mockRejectedValue(new Error("offline"));
    expect((await resolveResumeTarget(m)).open).toBe(m);
  });
  it("複数の置き場所＝開いているプロジェクト→更新が新しい順", async () => {
    const m = mk("m", "melody");
    const a = mk("a", "section", { updated: "2026-07-01", tags: ["prj:夏"] });
    const b = mk("b", "section", { updated: "2026-07-20" });
    world([m, a, b], { m: ["a", "b"] });
    expect((await resolveResumeTarget(m)).open).toBe(b);
    expect((await resolveResumeTarget(m, "夏")).open).toBe(a);
  });
});
