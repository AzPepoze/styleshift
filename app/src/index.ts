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

defineExtension({ items: [lookCategory] });
