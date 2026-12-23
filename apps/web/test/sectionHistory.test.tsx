import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Neta } from "../src/api";

// 配置をメモリで持つ偽の保存先＝実際に置く/外すが効いた結果を読み直す。
const db = vi.hoisted(() => ({ edges: [] as { childId: string; position: number; ord: number }[], gone: new Set<string>(), offline: false }));
const { updateNeta, placeChild, removeChild } = vi.hoisted(() => ({ updateNeta: vi.fn(), placeChild: vi.fn(), removeChild: vi.fn() }));
vi.mock("../src/api", () => ({
  api: {
    getComposition: vi.fn(async (id: string) => ({
      neta: mk(id, "section"),
      children: db.edges.map((e) => ({ position: e.position, ord: e.ord, node: { neta: mk(e.childId, "melody"), children: [] } })),
    })),
    placeChild, removeChild, updateNeta,
    listNeta: vi.fn(async () => []), recommend: vi.fn(async () => []), getSong: vi.fn(async () => null),
    getPlacements: vi.fn(async () => ({ parents: [], placementCount: 1 })), getRelations: vi.fn(async () => []),
  },
}));
import { SectionEditor } from "../src/components/SectionEditor";
import { diffEdges } from "../src/sectionHistory";

const mk = (id: string, kind: string, over: Partial<Neta> = {}): Neta => ({
  id, kind, title: id, text: null, content: null, key: null, mode: null, tempo: null,
  meter: null, bars: null, mood: null, tags: [], created: "", updated: "", ...over,
});

beforeEach(() => {
  db.edges = [{ childId: "a", position: 0, ord: 0 }, { childId: "a", position: 4, ord: 0 }, { childId: "b", position: 8, ord: 0 }];
  db.gone.clear();
  db.offline = false;
  updateNeta.mockReset().mockResolvedValue({});
  placeChild.mockReset().mockImplementation(async (_p: string, childId: string, position: number, ord: number) => {
    if (db.offline || db.gone.has(childId)) throw new Error("ng");
    db.edges = [...db.edges.filter((e) => !(e.childId === childId && e.position === position)), { childId, position, ord }];
  });
  removeChild.mockReset().mockImplementation(async (_p: string, childId: string, position: number) => {
    if (db.offline) throw new Error("ng");
    db.edges = db.edges.filter((e) => !(e.childId === childId && e.position === position));
  });
});

const show = (id: string, over: Partial<Parameters<typeof SectionEditor>[0]> = {}) =>
  render(<SectionEditor neta={mk(id, "section")} keyPc={0} tempo={120} {...over} />);
const erase = async (label: string) => {
  await userEvent.click(screen.getByLabelText("mode-erase"));
  await userEvent.click(await screen.findByLabelText(label));
  await waitFor(() => expect(screen.queryByLabelText(label)).toBeNull());
};

describe("diffEdges", () => {
  const e = (childId: string, position: number, ord = 0) => ({ childId, position, ord });
  it("違うものだけを返し、段（ord）の違いは置き直しで直す", () => {
    expect(diffEdges([e("a", 0), e("b", 4), e("c", 8, 1)], [e("a", 0), e("d", 4), e("c", 8, 0)])).toEqual({
      place: [e("d", 4), e("c", 8, 0)], remove: [e("b", 4)],
    });
  });
});

describe("セクション画面の元に戻す／やり直す", () => {
  it("開いただけでは戻せない。外す→元に戻す→やり直す", async () => {
    show("h1");
    await screen.findByLabelText("block-b@8");
    expect(screen.getByLabelText("undo")).toBeDisabled();
    await erase("block-b@8");
    await userEvent.click(screen.getByLabelText("undo"));
    expect(await screen.findByLabelText("block-b@8")).toBeInTheDocument();
    expect(removeChild).toHaveBeenCalledTimes(1); // 差分だけ＝ほかの配置に触らない
    expect(placeChild).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.getByLabelText("redo")).toBeEnabled());
    await userEvent.click(screen.getByLabelText("redo"));
    await waitFor(() => expect(screen.queryByLabelText("block-b@8")).toBeNull());
  });
  it("小節数も戻る", async () => {
    show("h2");
    await screen.findByLabelText("block-b@8");
    await userEvent.click(screen.getByLabelText("bars-inc8"));
    await waitFor(() => expect(screen.getByLabelText("bars-count")).toHaveTextContent("16"));
    await userEvent.click(screen.getByLabelText("undo"));
    await waitFor(() => expect(screen.getByLabelText("bars-count")).toHaveTextContent("8"));
    expect(updateNeta).toHaveBeenLastCalledWith("h2", { bars: 8 });
  });
  it("潜って戻っても戻せる。離れている間に配置が変わっていたら履歴は捨てる", async () => {
    const first = show("h3");
    await screen.findByLabelText("block-b@8");
    await erase("block-b@8");
    first.unmount();
    const second = show("h3");
    await screen.findByLabelText("block-a@0");
    await waitFor(() => expect(screen.getByLabelText("undo")).toBeEnabled());
    second.unmount();
    db.edges = [...db.edges, { childId: "z", position: 16, ord: 0 }];
    show("h3");
    await screen.findByLabelText("block-z@16");
    expect(screen.getByLabelText("undo")).toBeDisabled();
  });
  it("つながらず何も戻せなければ知らせ、もう一度試せる", async () => {
    show("h4");
    await screen.findByLabelText("block-b@8");
    await erase("block-b@8");
    db.offline = true;
    await userEvent.click(screen.getByLabelText("undo"));
    expect(await screen.findByLabelText("history-report")).toBeInTheDocument();
    db.offline = false;
    await waitFor(() => expect(screen.getByLabelText("undo")).toBeEnabled());
    await userEvent.click(screen.getByLabelText("undo"));
    expect(await screen.findByLabelText("block-b@8")).toBeInTheDocument();
  });
  it("共有セクションの確認で「やめる」なら何も戻さず、履歴も残る", async () => {
    let answer: "save" | "cancel" = "save";
    const guardAction = vi.fn(async () => ({ action: answer }));
    show("h5", { cow: { guardAction, guard: guardAction } as never });
    await screen.findByLabelText("block-b@8");
    await erase("block-b@8");
    answer = "cancel";
    await userEvent.click(screen.getByLabelText("undo"));
    await waitFor(() => expect(guardAction).toHaveBeenCalledTimes(2));
    expect(screen.queryByLabelText("block-b@8")).toBeNull();
    await waitFor(() => expect(screen.getByLabelText("undo")).toBeEnabled());
  });
});
