import * as fs from "fs";
import * as path from "path";
import ts from "typescript";
import { log } from "./shared/logger";
import { ROOT, SRC, ensureDir } from "./shared/paths";

// ============================
// Config
// ============================

const TSCONFIG_PATH = path.join(ROOT, "tsconfig.json");
const HELPERS_DIR = path.join(SRC, "runtime/helpers");
const METADATA_DIR = "types";
const METADATA_FILE_NAME = "metadata.json";
const TYPE_FORMAT_FLAGS = ts.TypeFormatFlags.NoTruncation | ts.TypeFormatFlags.UseAliasDefinedOutsideCurrentScope;
const VOID_RETURN = /\) => (Promise<void>|void)$/;

// ============================
// Types
// ============================

export interface MetadataEntry {
	label: string;
	type: "function";
	file: string;
	detail: string;
	info: string;
}

type ExportedFunction = ts.FunctionDeclaration & { name: ts.Identifier };

// ============================
// Helpers
// ============================

function createCheckedProgram(filePaths: string[]): ts.Program {
	const config = ts.readConfigFile(TSCONFIG_PATH, ts.sys.readFile);
	const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, ROOT);
	return ts.createProgram(filePaths, parsed.options);
}

function isExported(fn: ts.FunctionDeclaration): boolean {
	return ts.getModifiers(fn)?.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword) ?? false;
}

function exportedFunctions(sourceFile: ts.SourceFile): ExportedFunction[] {
	return sourceFile.statements.filter(
		(statement): statement is ExportedFunction =>
			ts.isFunctionDeclaration(statement) && statement.name !== undefined && isExported(statement),
	);
}

/** Uses the written annotation when present, otherwise the type the checker infers. */
function typeText(annotation: ts.TypeNode | undefined, sourceFile: ts.SourceFile, inferred: () => string): string {
	const text = annotation ? annotation.getText(sourceFile) : inferred();
	return text.replace(/\s+/g, " ").trim();
}

function inferredTypeOf(node: ts.Node, checker: ts.TypeChecker): string {
	return checker.typeToString(checker.getTypeAtLocation(node), undefined, TYPE_FORMAT_FLAGS);
}

/** Destructured parameters are named "options" so the signature stays readable. */
function paramDeclaration(param: ts.ParameterDeclaration, sourceFile: ts.SourceFile, checker: ts.TypeChecker): string {
	const name = ts.isIdentifier(param.name) ? param.name.text : "options";
	const rest = param.dotDotDotToken ? "..." : "";
	const optional = param.questionToken || param.initializer ? "?" : "";
	const type = typeText(param.type, sourceFile, () => inferredTypeOf(param, checker));
	return `${rest}${name}${optional}: ${type}`;
}

function functionDetail(fn: ExportedFunction, sourceFile: ts.SourceFile, checker: ts.TypeChecker): string {
	const params = fn.parameters.map((param) => paramDeclaration(param, sourceFile, checker)).join(", ");
	const returnType = typeText(fn.type, sourceFile, () =>
		checker.typeToString(checker.getSignatureFromDeclaration(fn)!.getReturnType(), undefined, TYPE_FORMAT_FLAGS),
	);
	return `(${params}) => ${returnType}`;
}

function cleanJsDoc(raw: string): string {
	return raw
		.replace(/\*\/$/, "")
		.replace(/^\/\*\*/, "")
		.replace(/^\s*\* ?/gm, "")
		.trim();
}

function functionInfo(fn: ExportedFunction, sourceFile: ts.SourceFile): string {
	const doc = ts.getJSDocCommentsAndTags(fn).filter(ts.isJSDoc).at(-1);
	return doc ? cleanJsDoc(doc.getText(sourceFile)) : "";
}

function metadataFor(sourceFile: ts.SourceFile, checker: ts.TypeChecker): MetadataEntry[] {
	return exportedFunctions(sourceFile).map((fn): MetadataEntry => ({
		label: fn.name.text,
		type: "function",
		file: path.basename(sourceFile.fileName),
		detail: functionDetail(fn, sourceFile, checker),
		info: functionInfo(fn, sourceFile),
	}));
}

function summaryOf(info: string): string {
	const lines = info.split("\n");
	const tagStart = lines.findIndex((line) => line.trim().startsWith("@"));
	const summaryLines = tagStart === -1 ? lines : lines.slice(0, tagStart);
	return summaryLines.join(" ").trim();
}

function missingDocParts(entry: MetadataEntry): string[] {
	const missing: string[] = [];
	if (!summaryOf(entry.info)) missing.push("a summary");
	if (!entry.info.includes("@example")) missing.push("@example");
	if (!VOID_RETURN.test(entry.detail) && !entry.info.includes("@returns")) missing.push("@returns");
	return missing;
}

function warnMissingDocs(entry: MetadataEntry) {
	const missing = missingDocParts(entry);
	if (missing.length) log.warn(`${entry.label} (${entry.file}) is missing ${missing.join(", ")}`);
}

function helperSourceFiles(): string[] {
	return fs
		.readdirSync(HELPERS_DIR)
		.filter((fileName) => fileName.endsWith(".ts"))
		.map((fileName) => path.join(HELPERS_DIR, fileName));
}

// ============================
// Main logic
// ============================

/** Lists the exported functions of the given source files, with their signature and JSDoc. */
export function extractMetadata(filePaths: string[]): MetadataEntry[] {
	const program = createCheckedProgram(filePaths);
	const checker = program.getTypeChecker();
	return filePaths.flatMap((filePath) => {
		const sourceFile = program.getSourceFile(filePath);
		return sourceFile ? metadataFor(sourceFile, checker) : [];
	});
}

/** Writes types/metadata.json into the build folder, from the helper functions custom code may use. */
export function buildMetadata(buildDir: string) {
	const entries = extractMetadata(helperSourceFiles());
	entries.forEach(warnMissingDocs);
	const outDir = path.join(buildDir, METADATA_DIR);
	ensureDir(outDir);
	fs.writeFileSync(path.join(outDir, METADATA_FILE_NAME), JSON.stringify(entries, null, 2));
	log.success(`Wrote ${entries.length} metadata entries`);
}
