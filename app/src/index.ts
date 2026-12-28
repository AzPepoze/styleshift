import { defineExtension, type Category } from "#index";

const pageCategory: Category = {
	category: { icon: "web", label: "Page" },
	settings: [
		{
			type: "numberSlide",
			id: "PageZoom",
			name: "Page zoom",
			description: "Zooms the whole page. 100 leaves it unchanged.",
			value: 100,
			min: 50,
			max: 200,
			step: 5,
			unit: "%",
			updateFunction: (value) => {
				document.documentElement.style.zoom = String(Number(value) / 100);
			},
		},
		{
			type: "textInput",
			id: "PageFont",
			name: "Custom page font",
			description: "Font family for the page text. Leave empty to keep the page font.",
			value: "",
			updateFunction: (value) => {
				document.documentElement.style.fontFamily = String(value);
			},
		},
		{
			type: "checkbox",
			id: "HideScrollbars",
			name: "Hide scrollbars",
			description: "Hides the page scrollbars while the page still scrolls.",
			value: false,
			enableCss: "html { scrollbar-width: none; } ::-webkit-scrollbar { display: none; }",
		},
	],
};

defineExtension({ items: [pageCategory] });
