import { api, type Neta } from "./api";
import { beatsPerBar } from "./music";
import { projectTagsOf } from "./project";
import { contentDur, childDur, inLane, laneChildren, type SectionCtx } from "./sectionContext";
import { lanesForKind, spanOverlaps, type Child } from "./components/sectionLanes";

// 部品の画面から「セクションに入れる」（docs/design.md・2026-12-23）の判定と配置。
const PLACEABLE_KINDS: readonly string[] = ["melody", "chord_progression", "bass", "rhythm", "chord_pattern"];

export const canPlaceIntoSection = (n: Neta): boolean => PLACEABLE_KINDS.includes(n.kind) && n.scope !== "library";

export type Slot = { ok: true; row: number } | { ok: false; reason: "taken" | "meter" };

// 部品をセクションの1小節目に入れられるか。今ある配置とは重ねない。
export function slotFor(part: Neta, section: Neta, children: Child[]): Slot {
  const BPB = beatsPerBar(section.meter ?? undefined);
  if (part.meter != null && beatsPerBar(part.meter) !== BPB) return { ok: false, reason: "meter" };
  const LANES = lanesForKind("section");
  const ctx: SectionCtx = { children, LANES, keyPc: section.key ?? 0, mode: section.mode, BPB };
  const dur = contentDur(ctx, part.kind, part.content);
  const free = LANES.filter((l) => inLane(l, part.kind)).find(
    (l) => !laneChildren(ctx, l).some((c) => spanOverlaps(0, dur, c.position, childDur(ctx, c))),
  );
  return free ? { ok: true, row: free.row ?? 0 } : { ok: false, reason: "taken" };
}

export async function placeIntoExisting(part: Neta, sectionId: string, row: number): Promise<Neta> {
  await api.placeChild(sectionId, part.id, 0, row);
  return api.getNeta(sectionId);
}

// 調・長短も引き継ぐ＝引き継がないと着地の移調で、書いた高さから動いてしまう。
export async function placeIntoNewSection(part: Neta): Promise<Neta> {
  const section = await api.createNeta({
    kind: "section",
    title: "新しいセクション",
    key: part.key ?? undefined,
    mode: part.mode ?? undefined,
    tempo: part.tempo ?? undefined,
    meter: part.meter ?? undefined,
    tags: projectTagsOf(part.tags),
  });
  try {
    await api.placeChild(section.id, part.id, 0, 0);
  } catch (e) {
    await api.deleteNeta(section.id).catch(() => {}); // 空のセクションを残さない
    throw e;
  }
  return section;
}
