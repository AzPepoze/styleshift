import { statSync } from "node:fs";

function isStandaloneClone() {
	return statSync(".git", { throwIfNoEntry: false })?.isDirectory() ?? false;
}

// In a submodule .git is a file: the consumer's install must not change its git config.
if (isStandaloneClone()) {
	const { default: husky } = await import("husky");
	husky();
}
