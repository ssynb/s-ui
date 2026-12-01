import type { FontObservation } from "../../../server/page-inspect.ts";

export type FontFeedback = "loading" | "failed" | "empty" | "fallback" | "applied" | "unknown";
const normalized = (family: string) => family.replace(/["'\s]/g, "").toLowerCase();

export function fontFeedback(observation: FontObservation | undefined, family: string | undefined, pending: boolean, error?: string, requiresWebFont = false): FontFeedback {
	if (error) return "failed";
	if (pending) return "loading";
	if (!observation) return "unknown";
	if (!observation.count) return "empty";
	if (!observation.available) return "fallback";
	if (!family || family.includes("var(")) return "unknown";
	if (requiresWebFont) {
		const requested = family.split(",").map(normalized).filter((name) => !["serif", "sans-serif", "monospace", "cursive", "fantasy", "system-ui"].includes(name));
		const loaded = observation.loadedFamilies.map(normalized);
		if (requested.some((name) => !loaded.includes(name))) return "fallback";
	}
	return observation.families.every((actual) => normalized(actual) === normalized(family)) ? "applied" : "fallback";
}
