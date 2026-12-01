import { useContext, useEffect, useState } from "react";
import type { Locale, PageInspection, TokenValues, PreviewControl } from "../panels.ts";
import { ToolWindowVisible } from "../tool-window-visibility.ts";
import { FONTS, FONT_ROLES, type FontRole } from "./fonts.ts";
import { Tile, TextButton } from "./parts.tsx";
import type { PolishDraft } from "./state.ts";
import { FONT_SELECTORS } from "../../../server/design-tokens.ts";
import { fontFeedback } from "./font-feedback.ts";
import type { usePreviewSync } from "./hooks.ts";
import { STRINGS } from "./strings.ts";

type Props = {
	preview: PreviewControl;
	sync: ReturnType<typeof usePreviewSync>;
	locale: Locale;
	draft: PolishDraft;
	setDraft: (update: (d: PolishDraft) => PolishDraft) => void;
	saved: TokenValues;
	disabled: boolean;
	note?: string;
	inspection?: PageInspection;
};

export function FontSection({ locale, draft, setDraft, saved, disabled, note, preview, sync }: Props) {
	const s = STRINGS[locale];
	const visible = useContext(ToolWindowVisible);
	const [scopeError, setScopeError] = useState<string>();
	const [role, setRole] = useState<FontRole>("heading");
	const body = FONTS.find((f) => f.id === draft.fonts.body)?.family ?? saved[FONT_ROLES.body];
	const chosen = FONTS.find((f) => f.id === draft.fonts[role]);
	const followsBody = role === "ui" && (draft.fonts.ui === "body" || (!draft.fonts.ui && (!saved[FONT_ROLES.ui] || saved[FONT_ROLES.ui] === "var(--sui-font-sans)")));
	const family = followsBody ? body : (chosen?.family ?? saved[FONT_ROLES[role]]);
	const sample = sync.inspection?.typography?.[role].sample;
	useEffect(() => {
		if (!preview.ready || !visible) return;
		setScopeError(undefined);
		void preview.applyLayer("polish-font-scope", `${FONT_SELECTORS[role]} { outline: 1px dashed #3574f0; outline-offset: 2px; }`, preview.pageHref).catch((error: Error) => setScopeError(error.message));
		return () => { void preview.clearLayer("polish-font-scope").catch((error: Error) => setScopeError(error.message)); };
	}, [preview, role, sync.synced, visible]);
	const observation = sync.inspection?.typography?.[role];
	const feedback = fontFeedback(observation, family, sync.pending, sync.error, Boolean(FONTS.find((font) => font.family === family)?.urls.length));

	const pick = (id?: string) =>
		setDraft((d) => {
			const fonts = { ...d.fonts };
			const value = id === "body" ? "var(--sui-font-sans)" : FONTS.find((f) => f.id === id)?.family;
			if (id === undefined || value === saved[FONT_ROLES[role]] || (id === "body" && !saved[FONT_ROLES.ui])) delete fonts[role];
			else fonts[role] = id;
			return { ...d, fonts };
		});
	return (
		<section aria-label={s.fonts} className="space-y-3">
			<div className="flex gap-1" aria-label={s.fontRole}>
				{(Object.keys(FONT_ROLES) as FontRole[]).map((r) => (
					<button key={r} type="button" aria-pressed={role === r} onClick={() => setRole(r)} className={`h-8 cursor-pointer rounded px-2 text-xs ${role === r ? "bg-hover text-fg" : "text-muted"}`}>
						{s.fontRoles[r]}
					</button>
				))}
			</div>
			<p className="text-xs text-muted">{s.fontScope}</p>
			<p role="status" className={`text-xs ${feedback === "failed" || feedback === "fallback" ? "text-danger" : "text-muted"}`}>{s.fontFeedback[feedback]}{observation?.count ? ` (${observation.count})` : ""}</p>
			{scopeError && <p role="alert" className="text-xs text-danger">{s.previewFailed(scopeError)}</p>}
			{note && <p className="text-xs text-muted">{note}</p>}
			<fieldset disabled={disabled} className="space-y-3 disabled:opacity-50">
				<div className="flex items-center gap-2">
					<span className="flex-1 text-xs text-muted">{followsBody ? s.followBody : s.current}</span>
					<TextButton disabled={!draft.fonts[role]} onClick={() => pick()}>
						{s.reset}
					</TextButton>
				</div>
				{sample ? (
					<p className="break-words rounded bg-panel p-3 text-xl leading-relaxed">
						{sample}
					</p>
				) : (
					<p className="text-xs text-muted">{s.noFontSample}</p>
				)}
				{role === "ui" && (
					<Tile selected={followsBody} onClick={() => pick("body")} className="w-full p-2 text-xs">
						{s.followBody}
					</Tile>
				)}
				<div className="space-y-1.5">
					{FONTS.map((font) => (
						<Tile key={font.id} selected={draft.fonts[role] ? draft.fonts[role] === font.id : saved[FONT_ROLES[role]] === font.family} onClick={() => pick(font.id)} className="w-full p-2 text-xs">
							{font.name[locale]}
						</Tile>
					))}
				</div>
			</fieldset>
		</section>
	);
}
