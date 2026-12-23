import { api, type Neta } from "./api";
import { projectName, projectTagsOf } from "./project";

// ライブラリの型を複製して曲・セクションへ置くとき、複製に親のプロジェクト所属を付ける。
// 所属付けの失敗で配置そのものは止めない（未仕分けに残るだけ・あとから手で入れられる）。
export async function copyIntoParent(id: string, parentTags: readonly string[] | undefined): Promise<Neta> {
  const copy = await api.copyNeta(id);
  for (const tag of projectTagsOf(parentTags)) await api.assignProject(copy.id, projectName(tag)).catch(() => {});
  return copy;
}
