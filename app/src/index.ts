import { defineExtension, type Category } from "#index";
import { DEFAULT_ZOOM, pageFontCss, pageZoomCss } from "./pageCss";

const pageCategory: Category = {
	category: { icon: "web", label: "Page" },
	settings: [
		{
			type: "numberSlide",
			id: "PageZoom",
			name: "Page zoom",
			description: "Zooms the whole page. 100 leaves it unchanged.",
			value: DEFAULT_ZOOM,
			min: 50,
			max: 200,
			step: 5,
			unit: "%",
			constantCss: pageZoomCss,
		},
		{
			type: "textInput",
			id: "PageFont",
			name: "Custom page font",
			description: "Font family for the page text. Leave empty to keep the page font.",
			value: "",
			constantCss: pageFontCss,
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
