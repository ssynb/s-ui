// 设计变量文件的读取与确定性改写：只动给出的变量值和顶部的字体 @import 行，其余文字原样保留。
import { existsSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { CONTROL_SELECTOR, DESIGN_TOKENS, fontRules, type TokenName, TOKENS_FILE, type TokenValues } from "./design-tokens.ts";
import type { PolishStatus } from "./modules/polish.ts";

const TOKEN_NAMES = new Set<string>(DESIGN_TOKENS.map((t) => t.name));
const IMPORT_LINE = /^\s*@import\s+url\(\s*["']?([^"')]+)["']?\s*\)\s*;?\s*$/;
const MAX_VALUE_LENGTH = 200;
// 会越出这条声明、改动文件其余部分的写法：结束声明或规则、开始或结束注释、转义、换行。
const ESCAPES_DECLARATION = /[;{}<>\\\n\r]|\/\*|\*\//;

const SAFE_IMPORT = /^https:\/\/[^\s"'()]+$/;
const CLOSERS: Record<string, string> = { ")": "(", "]": "[" };

/** 值必须完整地待在一条声明里：没有越界字符，引号成对，圆括号与方括号按嵌套配平（花括号已整体拒绝）。 */
function isSafeValue(value: string) {
	if (!value.trim() || value.length > MAX_VALUE_LENGTH || ESCAPES_DECLARATION.test(value)) return false;
	let quote: string | undefined;
	const open: string[] = [];
	for (const ch of value) {
		if (quote) {
			if (ch === quote) quote = undefined;
		} else if (ch === '"' || ch === "'") quote = ch;
		else if (ch === "(" || ch === "[") open.push(ch);
		else if (ch in CLOSERS && open.pop() !== CLOSERS[ch]) return false;
	}
	return !quote && open.length === 0;
}

function escapeRegExp(s: string) {
	return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function declaration(name: string) {
	return new RegExp(`(${escapeRegExp(name)}\\s*:\\s*)([^;]+?)(\\s*;)`);
}

function parse(text: string) {
	const values: TokenValues = {};
	for (const { name } of DESIGN_TOKENS) {
		const match = text.match(declaration(name));
		if (match) values[name] = match[2]!.trim();
	}
	const fontImports = text.split("\n").flatMap((line) => line.match(IMPORT_LINE)?.[1] ?? []);
	return { values, fontImports };
}

export async function readTokensStatus(dir: string): Promise<PolishStatus> {
	const path = join(dir, TOKENS_FILE);
	const text = existsSync(path) ? await readFile(path, "utf8") : "";
	const { values, fontImports } = parse(text);
	const missing = DESIGN_TOKENS.map((t) => t.name).filter((name) => name !== "--sui-font-ui" && name !== "--sui-font-page" && !(name in values)) as TokenName[];
	return { organized: Boolean(text) && missing.length === 0, file: TOKENS_FILE, values, missing, fontImports };
}

function replaceImports(text: string, imports: string[]) {
	const lines = text.split("\n");
	const isImport = (line: string) => IMPORT_LINE.test(line);
	const first = lines.findIndex(isImport);
	const fresh = imports.map((url) => `@import url("${url}");`);
	if (first === -1) return fresh.length ? [...fresh, "", ...lines].join("\n") : text;
	return [...lines.slice(0, first), ...fresh, ...lines.slice(first).filter((line) => !isImport(line))].join("\n");
}

/** 写回变量值与字体 @import；未整理（文件缺变量）时失败，非法值整体拒绝、文件不动。 */
export async function saveTokens(dir: string, values: TokenValues, fontImports?: string[]) {
	const status = await readTokensStatus(dir);
	if (!status.organized) throw new Error(`Design tokens are not organized yet (${TOKENS_FILE})`);
	for (const [name, value] of Object.entries(values)) {
		if (!TOKEN_NAMES.has(name)) throw new Error(`Unknown design token: ${name}`);
		if (!isSafeValue(value!)) throw new Error(`Invalid value for ${name}`);
	}
	for (const url of fontImports ?? []) {
		if (!status.fontImports.includes(url) && !SAFE_IMPORT.test(url)) throw new Error(`Font imports must be https URLs: ${url}`);
	}

	const path = join(dir, TOKENS_FILE);
	let text = await readFile(path, "utf8");
	for (const [name, value] of Object.entries(values)) {
		if ((name === "--sui-font-ui" || name === "--sui-font-page") && !declaration(name).test(text)) text += `\n:root { ${name}: ${value!.trim()}; }\n`;
		text = text.replace(declaration(name), (_m, head: string, _old: string, tail: string) => `${head}${value!.trim()}${tail}`);
	}
	const legacyRules = {
		"--sui-font-sans": ['body { font-family: var(--sui-font-sans) !important; }'],
		"--sui-font-heading": [':is(h1, h2, h3, h4, h5, h6, [role="heading"]) { font-family: var(--sui-font-heading) !important; }'],
		"--sui-font-ui": [
			':is(button, input, textarea, select, [role="button"], [role="tab"], [role="menuitem"]) { font-family: var(--sui-font-ui, var(--sui-font-sans)) !important; }',
			`${CONTROL_SELECTOR} { font-family: var(--sui-font-ui, var(--sui-font-sans)) !important; }`,
		],
	};
	for (const [name, rules] of Object.entries(legacyRules)) {
		if (!values[name as TokenName]) continue;
		for (const rule of rules) text = text.replace(new RegExp(`${escapeRegExp(rule)}\\n?`, "g"), "");
	}
	for (const rule of fontRules(values)) if (!text.includes(rule)) text += `\n${rule}\n`;
	if (fontImports) text = replaceImports(text, fontImports);
	await writeFile(path, text);
	return readTokensStatus(dir);
}
