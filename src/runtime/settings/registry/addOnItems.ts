import type { Category } from "../types/styleshiftTypes";

/** Copies categories and their settings, so edits to the add-on list never change the project definition. */
export function copyAddOnItems(categories: Category[]): Category[] {
	return categories.map((category) => ({
		...category,
		settings: category.settings.map((setting) => ({ ...setting })),
	}));
}

/** The user's custom items. Only a missing list gives the project's items: an empty one means the user has none. */
export function resolveAddOnItems(stored: unknown, projectItems: Category[] = []): Category[] {
	if (stored == null) return copyAddOnItems(projectItems);
	return Array.isArray(stored) ? stored : [];
}
