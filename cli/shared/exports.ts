import * as fs from "fs";
import ts from "typescript";

// ============================
// Main logic
// ============================

function valueExportNames(declaration: ts.ExportDeclaration): string[] {
	if (declaration.isTypeOnly) return [];
	const clause = declaration.exportClause;
	if (!clause || !ts.isNamedExports(clause)) return [];
	return clause.elements.filter((element) => !element.isTypeOnly).map((element) => element.name.text);
}

/** Names of the value exports of a module, read from its source text without running it. */
export function listValueExports(filePath: string): string[] {
	const text = fs.readFileSync(filePath, "utf8");
	const source = ts.createSourceFile(filePath, text, ts.ScriptTarget.Latest, true);
	return source.statements.filter(ts.isExportDeclaration).flatMap(valueExportNames);
}
