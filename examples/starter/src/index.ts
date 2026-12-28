import { createSuccess, defineExtension, type Category } from "styleshift";

const lookCategory: Category = {
	category: { icon: "palette", label: "Look" },
	settings: [
		{
			type: "checkbox",
			id: "EnableStarterCss",
			name: "Enable starter CSS",
			description: "Outlines the page body while on.",
			value: false,
			enableCss: "body { outline: 2px solid #ff0000; }",
		},
		{
			type: "color",
			id: "StarterColor",
			name: "Starter color",
			description: "Sets the --starter-color variable.",
			value: "#ff0000",
			varCss: "--starter-color",
		},
		{
			type: "button",
			id: "StarterButton",
			name: "Show notification",
			description: "Shows a success notification.",
			clickFunction: () => {
				void createSuccess("Starter button clicked");
			},
		},
	],
};

defineExtension({ items: [lookCategory] });
