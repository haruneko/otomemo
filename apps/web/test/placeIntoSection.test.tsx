import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const { getComposition, getNeta, getPlacements, listNeta, createNeta, placeChild, deleteNeta } = vi.hoisted(() => ({
  getComposition: vi.fn(), getNeta: vi.fn(), getPlacements: vi.fn(), listNeta: vi.fn(),
  createNeta: vi.fn(), placeChild: vi.fn(), deleteNeta: vi.fn(),
}));
vi.mock("../src/api", () => ({ api: { getComposition, getNeta, getPlacements, listNeta, createNeta, placeChild, deleteNeta } }));

import { slotFor, placeIntoNewSection, canPlaceIntoSection } from "../src/placeIntoSection";
import { PlaceIntoSheet } from "../src/components/PlaceIntoSheet";
import type { Child } from "../src/components/sectionLanes";
import type { Neta } from "../src/api";

const mk = (id: string, kind: string, over: Partial<Neta> = {}): Neta => ({
  id, kind, title: id, text: null, content: null, key: null, mode: null, tempo: null,
  meter: null, bars: null, mood: null, tags: [], created: "", updated: "2026-07-10", ...over,
});
const notes = (dur: number) => ({ notes: [{ pitch: 60, start: 0, dur }] });
const kid = (n: Neta, position = 0, ord = 0): Child => ({ position, ord, node: { neta: n, children: [] } });

beforeEach(() => {
  for (const f of [getComposition, getNeta, getPlacements, listNeta, createNeta, placeChild, deleteNeta]) f.mockReset();
  getPlacements.mockResolvedValue({ parents: [], placementCount: 0 });
  placeChild.mockResolvedValue({ ok: true });
  deleteNeta.mockResolvedValue({ deleted: true });
});

describe("slotFor（1小節目に入れられるか）", () => {
  const mel = mk("m", "melody", { content: notes(8) });
  const sec = mk("s", "section", { meter: "4/4" });
  it("空いていれば入る・別パートは邪魔しない", () => {
    expect(slotFor(mel, sec, [kid(mk("b", "bass", { content: notes(8) }))])).toEqual({ ok: true, row: 0 });
  });
  it("尺が重なる同じパートがあれば入らない・後ろにあって重ならなければ入る", () => {
    const other = mk("o", "melody", { content: notes(4) });
    expect(slotFor(mel, sec, [kid(other, 4)])).toEqual({ ok: false, reason: "taken" });
    expect(slotFor(mel, sec, [kid(other, 8)])).toEqual({ ok: true, row: 0 });
  });
  it("拍子がちがえば入らない（未設定の部品は合わせる）", () => {
    expect(slotFor({ ...mel, meter: "6/8" }, sec, [])).toEqual({ ok: false, reason: "meter" });
    expect(slotFor({ ...mel, meter: null }, { ...sec, meter: "6/8" }, [])).toEqual({ ok: true, row: 0 });
  });
  it("コード楽器は1段目が埋まっていれば2段目、両方埋まっていれば入らない", () => {
    const cp = mk("c", "chord_pattern"), x = mk("x", "chord_pattern");
    expect(slotFor(cp, sec, [kid(x)])).toEqual({ ok: true, row: 1 });
    expect(slotFor(cp, sec, [kid(x), kid(x, 0, 1)])).toEqual({ ok: false, reason: "taken" });
  });
  it("対象は5種の自作の部品だけ", () => {
    expect(canPlaceIntoSection(mel)).toBe(true);
    expect(canPlaceIntoSection({ ...mel, scope: "library" })).toBe(false);
    expect(canPlaceIntoSection(sec)).toBe(false);
    expect(canPlaceIntoSection(mk("l", "lyric"))).toBe(false);
  });
});

describe("placeIntoNewSection", () => {
  const mel = mk("m", "melody", { key: 9, mode: "minor", tempo: 96, meter: "6/8", tags: ["prj:夏", "切ない"] });
  it("調・拍子・テンポ・プロジェクトを引き継いで作り、置く", async () => {
    createNeta.mockResolvedValue(mk("new", "section"));
    await placeIntoNewSection(mel);
    expect(createNeta).toHaveBeenCalledWith({
      kind: "section", title: "新しいセクション", key: 9, mode: "minor", tempo: 96, meter: "6/8", tags: ["prj:夏"],
    });
    expect(placeChild).toHaveBeenCalledWith("new", "m", 0, 0);
  });
  it("置けなければ作ったセクションを消して失敗を伝える", async () => {
    createNeta.mockResolvedValue(mk("new", "section"));
    placeChild.mockRejectedValue(new Error("offline"));
    await expect(placeIntoNewSection(mel)).rejects.toThrow();
    expect(deleteNeta).toHaveBeenCalledWith("new");
  });
});

describe("PlaceIntoSheet", () => {
  const mel = mk("m", "melody", { content: notes(8), tags: ["prj:夏"] });
  it("同じプロジェクトを先に並べ、埋まっているものは選べず、空きを選ぶと置いて開く", async () => {
    const free = mk("空き", "section", { updated: "2026-07-01", tags: ["prj:夏"] });
    const full = mk("満員", "section", { updated: "2026-07-20" });
    const song = mk("星空", "song");
    listNeta.mockResolvedValue([full, free]);
    getComposition.mockImplementation(async (id: string) => ({
      neta: id === full.id ? full : free, children: id === full.id ? [kid(mk("o", "melody", { content: notes(4) }))] : [],
    }));
    getPlacements.mockImplementation(async (id: string) => ({ parents: id === free.id ? [{ parentId: "星空", positions: [0] }] : [], placementCount: 1 }));
    getNeta.mockImplementation(async (id: string) => (id === "星空" ? song : free));
    const onPlaced = vi.fn();
    render(<PlaceIntoSheet part={mel} onPlaced={onPlaced} onClose={vi.fn()} />);
    await waitFor(() => expect(screen.getByLabelText("place-into-空き")).toBeEnabled());
    const rows = screen.getAllByRole("button", { name: /^place-into-(空き|満員)$/ });
    expect(rows.map((r) => r.getAttribute("aria-label"))).toEqual(["place-into-空き", "place-into-満員"]);
    expect(rows[0]).toHaveTextContent("星空 › 空き");
    expect(rows[1]).toBeDisabled();
    expect(rows[1]).toHaveTextContent("メロあり");
    await userEvent.click(rows[0]!);
    await waitFor(() => expect(onPlaced).toHaveBeenCalledWith(free));
    expect(placeChild).toHaveBeenCalledWith("空き", "m", 0, 0);
  });
  it("失敗したら閉じずに知らせる", async () => {
    listNeta.mockResolvedValue([]);
    createNeta.mockRejectedValue(new Error("offline"));
    const onPlaced = vi.fn();
    render(<PlaceIntoSheet part={mel} onPlaced={onPlaced} onClose={vi.fn()} />);
    await userEvent.click(screen.getByLabelText("place-into-new"));
    expect(await screen.findByRole("alert")).toHaveTextContent("入れられませんでした");
    expect(onPlaced).not.toHaveBeenCalled();
  });
});
