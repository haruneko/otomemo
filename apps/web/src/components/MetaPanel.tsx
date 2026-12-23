// 編集画面のメタ設定パネル（共通パーツ化 CP1・design「編集画面の共通パーツ化」）。
// 折りたたみトグル＋要約＋メタ本体（調/mode/拍子/tempo/音色/+4拍/継続調査/タグ/ムード）。
// ※MIDI書き出しは単体編集画面から撤去済（2026-07-04）＝Section の いじる▾ のみ。
// どの枠を出すかは flags で決める（kind 分岐を集約）。折りたたみ状態(localStorage)と要約はここに閉じる。
import { useState } from "react";
import { GM_INSTRUMENTS, GM_ALL_FAMILIES, gmLabel, beatsPerBar, singVoiceLabel, isGuitarProgram, PITCH_NAMES as KEY_NAMES, type SingVoice, type Feel } from "../music";
import { NumberField } from "./NumberField";
import { BarsControl } from "./BarsControl";
import { NoriRow } from "./NoriRow";
import { Icon } from "./Icon";

const METERS = ["4/4", "3/4", "6/8", "2/4", "5/4", "12/8"];

// 奏法UIスライスA：chord_pattern の「奏法」二段（音色→奏法・「歌声→声」と同型）。
// content.voicing.style/strumMs＋content.mode に写像できる項目だけ露出する（写像不能＝カッティング/白玉/コンピング
// ＝S2 型辞書 or リズム hits 待ち＝出さない）。ゼロ操作の主動線＝おまかせ(auto)が既定。
export type PerfKey = "auto" | "stroke" | "arp" | "keyboard";
export interface PerfState {
  style?: "keyboard" | "guitar" | "auto";
  strumMs?: number;
  mode: "strum" | "arp";
  program: number; // 音色ファミリで選択肢を出し分け＋auto の奏法導出（ギター系→ギター）に使う。
  set: (patch: { style?: "keyboard" | "guitar" | "auto"; strumMs?: number; mode?: "strum" | "arp" }) => void;
}
// 音色ファミリ→奏法選択肢（ギター系は4択・他は2択＝写像できるものだけ）。
export function perfOptionsFor(program: number): { key: PerfKey; label: string }[] {
  if (isGuitarProgram(program))
    return [
      { key: "auto", label: "おまかせ（ギター）" },
      { key: "stroke", label: "ストローク" },
      { key: "arp", label: "アルペジオ" },
      { key: "keyboard", label: "鍵盤風に弾く" },
    ];
  return [
    { key: "auto", label: "おまかせ" },
    { key: "arp", label: "アルペジオ" },
  ];
}
// 現在の (style, mode) → 選択キー（mode:arp を最優先＝arp は style を問わず「アルペジオ」）。style 無し＝おまかせ相当だが
// 新規は auto 既定。keyboard 明示＝鍵盤風。guitar 明示＝ストローク。
export function perfKeyOf(style: PerfState["style"], mode: "strum" | "arp"): PerfKey {
  if (mode === "arp") return "arp";
  if (style === "guitar") return "stroke";
  if (style === "keyboard") return "keyboard";
  return "auto";
}
// 選択キー→ content パッチ（style/strumMs/mode）。ストロークだけ strumMs を中(14)に載せる（細かい段は CP エディタ＝スライスB）。
export function perfPatch(key: PerfKey): { style?: "keyboard" | "guitar" | "auto"; strumMs?: number; mode: "strum" | "arp" } {
  switch (key) {
    case "stroke": return { style: "guitar", mode: "strum", strumMs: 14 };
    case "arp": return { style: "auto", mode: "arp" };
    case "keyboard": return { style: "keyboard", mode: "strum" };
    default: return { style: "auto", mode: "strum" }; // auto
  }
}

export interface MetaFlags {
  collapsible: boolean; // 折りたたみUIを出すか（音楽ネタ＋section/song）
  showKey: boolean;
  showMeta: boolean; // テンポ
  isChord: boolean;
  isContainer: boolean;
  isMelody: boolean;
  isBass: boolean;
  isChordPat: boolean;
  isMusic: boolean;
  isThemeable: boolean;
  hasChords: boolean; // 調を推定ボタン（コードあり）
  showFeel: boolean; // C-6「ノリ」行（跳ね/人間味）を出すか＝melody/bass/counter/riff/相対bass のみ
}

export function MetaPanel(p: {
  flags: MetaFlags;
  keyPc: number;
  mode: string;
  meter: string;
  tempo: number;
  program: number;
  sing?: boolean; // #13c メロのみ：楽器＝「仮歌（歌声）」を選んでいるか。true＝▶で VOICEVOX 歌唱（歌詞あれば）。
  setSing?: (v: boolean) => void;
  // 歌わせる声（VOICEVOX frame_decode 声色）。案B二段＝歌声選択時だけ「声」ドロップダウンを出す（2026-07-17）。
  speaker?: number; // 未選択（undefined）＝api 既定（波音リツ 3009）。content に speaker キーを書かない＝bit一致。
  setSpeaker?: (v: number | undefined) => void;
  voices?: SingVoice[]; // 声の選択肢（curated＋engine frame_decode）。キャラ別 optgroup にまとめる。
  perf?: PerfState; // 奏法UIスライスA：chord_pattern の時だけ「奏法」二段（音色→奏法）。未指定＝出さない（他 kind）。
  // C-6「ノリ」行＝この単体ネタの content.feel（跳ね/人間味）。両0＝undefined＝feel キー削除（bit一致）。
  feel?: Feel;
  onFeelChange?: (f: Feel | undefined) => void;
  tags: string;
  mood: string;
  setKey: (v: number) => void;
  setMode: (v: string) => void;
  setMeter: (v: string) => void;
  setTempo: (v: number) => void;
  setProgram: (v: number) => void;
  setTags: (v: string) => void;
  setMood: (v: string) => void;
  onDetectKey: () => void;
  onExtendLen: () => void;
  onToggleSchedule: () => void;
  schedId: string | null;
  onPlaceInto?: () => void; // 部品→「セクションに入れる」。未指定＝ボタンを出さない。
  rollBars?: { len: number; setLen: (n: number) => void; pickup: number; setPickup: (n: number) => void; meter?: string } | null; // 小節/弱起（roll のみ・縦詰めで設定内へ・小節数は拍子基準）
}) {
  const f = p.flags;
  // 折りたたみ状態（localStorage 記憶・既定=畳む＝スマホの空間優先）。
  const [open, setOpen] = useState(() => {
    try {
      return localStorage.getItem("cm-editor-meta-open") === "1";
    } catch {
      return false;
    }
  });
  const toggle = () =>
    setOpen((v) => {
      const n = !v;
      try {
        localStorage.setItem("cm-editor-meta-open", n ? "1" : "0");
      } catch {
        /* localStorage不可でも動く */
      }
      return n;
    });
  const summary = [
    f.showKey ? `${KEY_NAMES[p.keyPc]} ${p.mode === "major" ? "長調" : "短調"}` : null,
    f.isContainer ? p.meter : null,
    f.showMeta ? `♩${p.tempo}` : null,
    f.isMelody && p.sing ? "仮歌（歌声）" : f.isMelody || f.isBass || f.isChordPat ? gmLabel(p.program) : null,
    p.rollBars ? `${Math.max(1, Math.round(p.rollBars.len / beatsPerBar(p.rollBars.meter)))}小節` : null,
    p.rollBars && p.rollBars.pickup > 0 ? `弱起${p.rollBars.pickup}` : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <>
      {f.collapsible && (
        <div className="editor-meta-row">
        <button type="button" className="editor-meta-toggle" aria-label="toggle-meta" aria-expanded={open} onClick={toggle}>
          <span className="emt-caret">{open ? "▾ 設定" : "▸ 設定"}</span>
          {!open && summary && <span className="editor-meta-summary">{summary}</span>}
        </button>
        {p.onPlaceInto && (
          <button type="button" className="editor-place-into" aria-label="セクションに入れる" title="セクションに入れる" onClick={p.onPlaceInto}>
            <Icon name="to-section" size={22} />
          </button>
        )}
        </div>
      )}
      {(!f.collapsible || open) && (
        <>
          {/* 属性行：調→長短→拍子→テンポ→音色→アクション の統一順。非該当kindはその枠を出さないだけ。 */}
          <div className="editor-attrs">
            {f.showKey && (
              <label className="meta">
                調
                <select aria-label="key" value={p.keyPc} onChange={(e) => p.setKey(Number(e.target.value))}>
                  {KEY_NAMES.map((nm, i) => (
                    <option key={i} value={i}>
                      {nm}
                    </option>
                  ))}
                </select>
                <select aria-label="mode" value={p.mode} onChange={(e) => p.setMode(e.target.value)}>
                  <option value="major">長調</option>
                  <option value="minor">短調</option>
                </select>
              </label>
            )}
            {f.isChord && f.hasChords && (
              <button type="button" aria-label="detect-key" title="コードから調を推定して設定（クリックで候補=Cmaj/Am 等を順に切替）" onClick={p.onDetectKey}>
                調を推定
              </button>
            )}
            {(f.isMusic || f.isContainer) && (
              // 拍子はテンポ(showMeta)と同じく全ての拍グリッドkindで編集可＝単体のメロ/ベース等も
              // 6/8 等に切替できる（roll のグリッドと MIDI 拍子ヘッダに反映）。旧=container限定は非対称の見落とし。
              <label className="meta">
                拍子
                <select aria-label="meter" value={p.meter} onChange={(e) => p.setMeter(e.target.value)}>
                  {METERS.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {f.showMeta && (
              <label className="meta">
                ♩
                <NumberField aria-label="tempo" min={20} max={300} value={p.tempo} onChange={p.setTempo} />
              </label>
            )}
            {(f.isMelody || f.isBass || f.isChordPat) && (
              <label className="meta">
                音色
                <select
                  aria-label="program"
                  value={p.sing ? "sing" : String(p.program)}
                  onChange={(e) => {
                    if (e.target.value === "sing") p.setSing?.(true); // #13c 仮歌＝歌声で鳴らす（歌詞あれば▶で歌う・無ければフォールバック楽器）
                    else { p.setSing?.(false); p.setProgram(Number(e.target.value)); }
                  }}
                >
                  {f.isMelody && p.setSing && (
                    <optgroup label="歌声">
                      <option value="sing">仮歌（歌声）</option>
                    </optgroup>
                  )}
                  <optgroup label="よく使う">
                    {GM_INSTRUMENTS.map((g) => (
                      <option key={`q${g.value}`} value={g.value}>
                        {g.label}
                      </option>
                    ))}
                  </optgroup>
                  {GM_ALL_FAMILIES.map((fam, fi) => (
                    <optgroup key={fam.family} label={fam.family}>
                      {fam.names.map((name, i) => (
                        <option key={fi * 8 + i} value={fi * 8 + i}>
                          {name}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
              </label>
            )}
            {/* 奏法UIスライスA：chord_pattern の時だけ「奏法」二段を音色の直下に出す（「歌声→声」と同型）。
                選択肢は音色ファミリで出し分け（perfOptionsFor）。写像できる項目だけ＝細かい段は CP エディタ（スライスB）。 */}
            {f.isChordPat && p.perf && (() => {
              const perf = p.perf;
              const cur = perfKeyOf(perf.style, perf.mode);
              const opts = perfOptionsFor(perf.program);
              // 現在キーが選択肢に無い（他ファミリで明示 guitar 等）時も光らせるため補う。
              const all = opts.some((o) => o.key === cur) ? opts : [...opts, { key: cur, label: cur }];
              return (
                <label className="meta">
                  奏法
                  <select aria-label="performance" value={cur} onChange={(e) => perf.set(perfPatch(e.target.value as PerfKey))}>
                    {all.map((o) => (
                      <option key={o.key} value={o.key}>{o.label}</option>
                    ))}
                  </select>
                </label>
              );
            })()}
            {/* 案B二段：歌声を選んだ時だけ「声」ドロップダウンを出す（楽器ピッカーを 81 声で汚さない・2026-07-17）。
                声はキャラ別 optgroup。未選択＝api 既定（波音リツ）＝content に speaker を書かない（bit一致）。 */}
            {f.isMelody && p.sing && p.setSpeaker && (
              <label className="meta">
                声
                <select
                  aria-label="voice"
                  value={p.speaker != null ? String(p.speaker) : ""}
                  onChange={(e) => p.setSpeaker!(e.target.value === "" ? undefined : Number(e.target.value))}
                >
                  <option value="">既定（波音リツ）</option>
                  {Object.entries(
                    (p.voices ?? []).reduce<Record<string, SingVoice[]>>((acc, v) => {
                      (acc[v.character] ??= []).push(v);
                      return acc;
                    }, {}),
                  ).map(([character, vs]) => (
                    <optgroup key={character} label={character}>
                      {vs.map((v) => (
                        <option key={v.id} value={v.id}>
                          {singVoiceLabel(v)}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
              </label>
            )}
            {f.isMelody && (
              <button type="button" onClick={p.onExtendLen}>
                ＋1小節
              </button>
            )}
            {/* 単体ネタの MIDI 書き出しは編集画面から撤去（薄く保つ・2026-07-04）。書き出しは Section
                本体（合成/分割）から。将来は「エクスポート機能でネタを選ぶ」導線も可。 */}
            {f.isThemeable && (
              <button type="button" className={p.schedId ? "primary" : ""} aria-label="continuous-research" title="このテーマを見てない間も継続して調べ、参考をトレイに溜める" onClick={p.onToggleSchedule}>
                <span className="ic-inline"><Icon name="loop" size={14} /></span> {p.schedId ? "継続調査中" : "継続して調べる"}
              </button>
            )}
          </div>
          {/* C-6「ノリ」行＝単音/複声ライン系（melody/bass/counter/riff/相対bass）に跳ね/人間味を常設。
              保存先＝この単体ネタの content.feel（section の TinkerSheet とは別・楽器単位）。両0＝キー削除でbit一致。 */}
          {f.showFeel && p.onFeelChange && (
            <NoriRow feel={p.feel} onChange={p.onFeelChange} />
          )}
          {/* 小節/弱起（roll のみ・縦詰めで設定内へ移動）。 */}
          {p.rollBars && (
            <div className="roll-controls">
              <BarsControl
                bars={Math.max(1, Math.round(p.rollBars.len / beatsPerBar(p.rollBars.meter)))}
                max={Math.max(4, Math.ceil(p.rollBars.len / beatsPerBar(p.rollBars.meter)))}
                onChange={(n) => p.rollBars!.setLen(n * beatsPerBar(p.rollBars!.meter))}
              />
              <div className="bars-control" title="弱起（拍0の前の空き）">
                <span className="muted">弱起</span>
                <button type="button" aria-label="pickup-dec" disabled={p.rollBars.pickup <= 0} onClick={() => p.rollBars!.setPickup(Math.max(0, p.rollBars!.pickup - 1))}>−</button>
                <span aria-label="pickup-count">{p.rollBars.pickup}</span>
                <button type="button" aria-label="pickup-inc" disabled={p.rollBars.pickup >= 4} onClick={() => p.rollBars!.setPickup(p.rollBars!.pickup + 1)}>＋</button>
              </div>
            </div>
          )}
          <div className="editor-meta-row">
            <input aria-label="tags" className="editor-tags" placeholder="タグ（スペース区切り）" value={p.tags} onChange={(e) => p.setTags(e.target.value)} />
            <input aria-label="mood" className="editor-tags" placeholder="ムード（任意・例：切ない/疾走）" value={p.mood} onChange={(e) => p.setMood(e.target.value)} />
          </div>
        </>
      )}
    </>
  );
}
