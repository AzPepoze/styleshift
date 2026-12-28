// @ts-nocheck -- Bun's test globals are not part of the extension TypeScript program.
import { expect, test } from "bun:test";
import { withPackPermissions } from "../../cli/shared/extension-build";

const base = {
	manifest_version: 3,
	permissions: ["storage", "unlimitedStorage", "scripting"],
	minimum_chrome_version: "88",
};

test("Chromium asks for userScripts at install and needs Chrome 133", () => {
	const manifest = withPackPermissions(base, false);
	expect(manifest.permissions).toEqual(["storage", "unlimitedStorage", "scripting", "userScripts"]);
	expect(manifest.minimum_chrome_version).toBe("133");
	expect(manifest.optional_permissions).toBeUndefined();
});

test("Firefox makes userScripts optional and needs Firefox 136", () => {
	const manifest = withPackPermissions(base, true);
	expect(manifest.permissions).toEqual(base.permissions);
	expect(manifest.optional_permissions).toEqual(["userScripts"]);
	expect(manifest.browser_specific_settings.gecko.strict_min_version).toBe("136.0");
});

test("userScripts is listed once when the template already has it", () => {
	const manifest = withPackPermissions({ ...base, permissions: ["userScripts"] }, false);
	expect(manifest.permissions).toEqual(["userScripts"]);
});
