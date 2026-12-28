import { defineExtension, type Category } from "#index";

const lookCategory: Category = {
	category: { icon: "palette", label: "Look" },
	settings: [
		{
			type: "checkbox",
			id: "EnableDemoCss",
			name: "Enable demo CSS",
			description: "Outlines the page body while on.",
			value: false,
			enableCss: "body { outline: 2px solid #ff0000; }",
		},
		{
			type: "color",
			id: "DemoColor",
			name: "Demo color",
			description: "Sets the --demo-color variable.",
			value: "#ff0000",
			varCss: "--demo-color",
		},
		{
			type: "dropdown",
			id: "DemoMode",
			name: "Demo mode",
			description: "Picks one of two demo modes.",
			value: "first",
			options: [
				{ label: "First", value: "first" },
				{ label: "Second", value: "second" },
			],
		},
	],
};

const tutorialSteps = [
	{ id: "first", tier: "core", title: "First step", accent: "#8b7cf6", body: "The first test step.", bullets: [] },
	{ id: "last", tier: "core", title: "Last step", accent: "#8b7cf6", body: "The last test step.", bullets: [] },
];

const presets = [{ id: "clean", name: "Clean", settings: { DemoColor: "#ff00ff" } }];

defineExtension({ items: [lookCategory], presets, tutorial: { steps: tutorialSteps } });
