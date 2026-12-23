import { describe, it, expect, vi } from "vitest";
const { copyNeta, assignProject } = vi.hoisted(() => ({ copyNeta: vi.fn(), assignProject: vi.fn() }));
vi.mock("../src/api", () => ({ api: { copyNeta, assignProject } }));
import { copyIntoParent } from "../src/copyIntoParent";

describe("copyIntoParent（ライブラリの型を曲・セクションへ）", () => {
  it("複製に親のプロジェクトだけを付け、付けられなくても複製は返す", async () => {
    copyNeta.mockResolvedValue({ id: "c" });
    assignProject.mockRejectedValue(new Error("offline"));
    expect(await copyIntoParent("lib", ["prj:夏", "role:verse"])).toEqual({ id: "c" });
    expect(assignProject.mock.calls).toEqual([["c", "夏"]]);
  });
});
