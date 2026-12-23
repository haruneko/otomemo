import { api, type Neta } from "./api";
import { CONTAINER_KINDS, KIND_LABEL } from "./kinds";
import { projectTag } from "./project";

// 「つづきから」が開く先（docs/design.md トップ契約・2026-12-23）。
// 作業はセクションや曲の中で進むので、最後に触った部品ではなく、それが置かれている場所へ戻す。
export type ResumeTarget = {
  open: Neta; // タップで開くネタ（セクション／曲。置き場所が無ければ部品そのもの）
  song: Neta | null; // open がセクションのとき、それが入っている曲（表示用）
  touched: Neta; // 最後に更新されたネタ
};

// id を直接置いている親を1つ選ぶ。開いているプロジェクトのもの→更新が新しいもの、の順。
async function parentOf(id: string, activeProject?: string): Promise<Neta | null> {
  const { parents } = await api.getPlacements(id);
  const found = await Promise.all(parents.map((p) => api.getNeta(p.parentId).catch(() => null)));
  const inProject = (n: Neta) => (activeProject && n.tags.includes(projectTag(activeProject)) ? 1 : 0);
  return (
    found
      .filter((n): n is Neta => !!n)
      .sort((a, b) => inProject(b) - inProject(a) || (b.updated ?? "").localeCompare(a.updated ?? ""))[0] ?? null
  );
}

export async function resolveResumeTarget(touched: Neta, activeProject?: string): Promise<ResumeTarget> {
  try {
    const open = CONTAINER_KINDS.includes(touched.kind) ? touched : ((await parentOf(touched.id, activeProject)) ?? touched);
    const above = open.kind === "section" ? await parentOf(open.id, activeProject).catch(() => null) : null;
    return { open, song: above?.kind === "song" ? above : null, touched };
  } catch {
    return { open: touched, song: null, touched }; // 読めないときも続きへの入口は残す
  }
}

const nameOf = (n: Neta): string => n.title ?? n.text ?? "（無題）";
const kindOf = (n: Neta): string => KIND_LABEL[n.kind] ?? n.kind;

export const resumeTitle = (t: ResumeTarget): string => (t.song ? `${nameOf(t.song)} › ` : "") + nameOf(t.open);
export const resumeKind = (t: ResumeTarget): string =>
  t.open.id === t.touched.id ? kindOf(t.open) : `${kindOf(t.open)}（最後に触ったのは${kindOf(t.touched)}）`;
