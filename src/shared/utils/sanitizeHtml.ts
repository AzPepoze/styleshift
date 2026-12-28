import DOMPurify from "dompurify";

// ============================
// Config
// ============================

/** Tags a stored string may never render. DOMPurify already drops scripts, event handlers and javascript: URLs. */
const FORBIDDEN_TAGS = ["style", "iframe", "object", "embed", "form"];

// ============================
// Main logic
// ============================

/** Makes a stored HTML string safe for {@html}. Keeps formatting, links and images; drops scripts, event handlers, javascript: URLs, frames, forms and styles. */
export function sanitizeHtml(html: string): string {
	return DOMPurify.sanitize(html, { FORBID_TAGS: FORBIDDEN_TAGS });
}
