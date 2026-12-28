<script lang="ts">
	let {
		target,
		onResize = () => {},
		onResizeStart = () => {},
		onResizeEnd = () => {},
		minWidth = 300,
		minHeight = 200,
		aspectRatio = 0,
	}: {
		target: HTMLElement;
		onResize?: (size: { width: number; height: number; x: number; y: number }) => void;
		onResizeStart?: () => void;
		onResizeEnd?: () => void;
		minWidth?: number;
		minHeight?: number;
		aspectRatio?: number;
	} = $props();

	type Direction = "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw";

	let activeDir = $state<Direction | null>(null);

	function handleMouseDown(e: MouseEvent, dir: Direction) {
		if (!target) return;
		e.preventDefault();
		e.stopPropagation();

		activeDir = dir;
		onResizeStart();

		const startX = e.clientX;
		const startY = e.clientY;
		const startWidth = target.offsetWidth;
		const startHeight = target.offsetHeight;
		const rect = target.getBoundingClientRect();
		const startLeft = rect.left;
		const startTop = rect.top;

		const _viewportWidth = window.innerWidth;
		const _viewportHeight = window.innerHeight;

		function onMouseMove(e: MouseEvent) {
			let newWidth = startWidth;
			let newHeight = startHeight;
			let newLeft = startLeft;
			let newTop = startTop;

			const dx = e.clientX - startX;
			const dy = e.clientY - startY;

			const minVisibleWidth = minWidth * 0.1;
			const minVisibleHeight = Math.max(40, minHeight * 0.1);

			if (dir.includes("e")) {
				newWidth = Math.max(minWidth, startWidth + dx);
				if (newLeft + newWidth < minVisibleWidth) {
					newWidth = minVisibleWidth - newLeft;
				}
			}
			if (dir.includes("w")) {
				const requestedWidth = startWidth - dx;
				if (requestedWidth >= minWidth) {
					newWidth = requestedWidth;
					newLeft = startLeft + dx;
				} else {
					newWidth = minWidth;
					newLeft = startLeft + (startWidth - minWidth);
				}
				const rightEdge = startLeft + startWidth;
				if (newLeft > rightEdge - minVisibleWidth) {
					newLeft = rightEdge - minVisibleWidth;
					newWidth = rightEdge - newLeft;
				}
			}

			if (dir.includes("s")) {
				newHeight = Math.max(minHeight, startHeight + dy);
				if (newTop + newHeight < minVisibleHeight) {
					newHeight = minVisibleHeight - newTop;
				}
			}
			if (dir.includes("n")) {
				const requestedHeight = startHeight - dy;
				if (requestedHeight >= minHeight) {
					newHeight = requestedHeight;
					newTop = startTop + dy;
				} else {
					newHeight = minHeight;
					newTop = startTop + (startHeight - minHeight);
				}
				if (newTop < 0) {
					newTop = 0;
					newHeight = startHeight + startTop;
				}
			}

			if (aspectRatio > 0) {
				if (dir === "e" || dir === "w") {
					newHeight = newWidth / aspectRatio;
				} else if (dir === "s" || dir === "n") {
					newWidth = newHeight * aspectRatio;
				} else {
					const currentRatio = newWidth / newHeight;
					if (currentRatio > aspectRatio) {
						newWidth = newHeight * aspectRatio;
					} else {
						newHeight = newWidth / aspectRatio;
					}
				}

				if (dir.includes("n")) {
					newTop = startTop + (startHeight - newHeight);
				}
				if (dir.includes("w")) {
					newLeft = startLeft + (startWidth - newWidth);
				}
			}

			target.style.width = `${Math.round(newWidth)}px`;
			target.style.height = `${Math.round(newHeight)}px`;
			target.style.translate = `${Math.round(newLeft)}px ${Math.round(newTop)}px`;

			onResize({
				width: newWidth,
				height: newHeight,
				x: newLeft,
				y: newTop,
			});
		}

		function onMouseUp() {
			activeDir = null;
			onResizeEnd();
			document.removeEventListener("mousemove", onMouseMove);
			document.removeEventListener("mouseup", onMouseUp);
			document.body.style.cursor = "";
		}

		document.addEventListener("mousemove", onMouseMove);
		document.addEventListener("mouseup", onMouseUp);

		const cursorMap: Record<Direction, string> = {
			n: "ns-resize",
			s: "ns-resize",
			e: "ew-resize",
			w: "ew-resize",
			ne: "nesw-resize",
			sw: "nesw-resize",
			nw: "nwse-resize",
			se: "nwse-resize",
		};
		document.body.style.cursor = cursorMap[dir];
	}
</script>

<div class="styleshift-window-resizer" role="presentation">
	<div
		class="handle n"
		class:active={activeDir === "n"}
		onmousedown={(e) => handleMouseDown(e, "n")}
		role="presentation"
	></div>
	<div
		class="handle s"
		class:active={activeDir === "s"}
		onmousedown={(e) => handleMouseDown(e, "s")}
		role="presentation"
	></div>
	<div
		class="handle e"
		class:active={activeDir === "e"}
		onmousedown={(e) => handleMouseDown(e, "e")}
		role="presentation"
	></div>
	<div
		class="handle w"
		class:active={activeDir === "w"}
		onmousedown={(e) => handleMouseDown(e, "w")}
		role="presentation"
	></div>

	<div
		class="handle nw"
		class:active={activeDir === "nw"}
		onmousedown={(e) => handleMouseDown(e, "nw")}
		role="presentation"
	></div>
	<div
		class="handle ne"
		class:active={activeDir === "ne"}
		onmousedown={(e) => handleMouseDown(e, "ne")}
		role="presentation"
	></div>
	<div
		class="handle se"
		class:active={activeDir === "se"}
		onmousedown={(e) => handleMouseDown(e, "se")}
		role="presentation"
	></div>
	<div
		class="handle sw"
		class:active={activeDir === "sw"}
		onmousedown={(e) => handleMouseDown(e, "sw")}
		role="presentation"
	></div>
</div>

<style lang="scss">
	.styleshift-window-resizer {
		--styleshift-handle-thickness: 4px;
		--styleshift-corner-size: 64px;
		--styleshift-glow-color: var(--styleshift-theme-0);

		position: absolute;
		top: 0;
		left: 0;
		width: 100%;
		height: 100%;
		pointer-events: none;
		z-index: 100;
		border-radius: inherit;
	}

	.handle {
		position: absolute;
		pointer-events: auto;
		background: transparent;
		transition: opacity 0.2s;
		opacity: 0;

		&.n,
		&.s {
			--styleshift-edge-dir: right;
		}
		&.e,
		&.w {
			--styleshift-edge-dir: bottom;
		}

		&.n,
		&.s,
		&.e,
		&.w {
			&:hover,
			&.active {
				background: linear-gradient(
					to var(--styleshift-edge-dir),
					transparent,
					var(--styleshift-glow-color) 25%,
					var(--styleshift-glow-color) 75%,
					transparent
				);
				filter: drop-shadow(0 0 6px var(--styleshift-glow-color));
				opacity: 1;
				z-index: 102;
			}
		}
		&.n {
			top: -2px;
			left: var(--styleshift-corner-size);
			right: var(--styleshift-corner-size);
			height: var(--styleshift-handle-thickness);
			cursor: ns-resize;
		}
		&.s {
			bottom: -2px;
			left: var(--styleshift-corner-size);
			right: var(--styleshift-corner-size);
			height: var(--styleshift-handle-thickness);
			cursor: ns-resize;
		}
		&.e {
			right: -2px;
			top: var(--styleshift-corner-size);
			bottom: var(--styleshift-corner-size);
			width: var(--styleshift-handle-thickness);
			cursor: ew-resize;
		}
		&.w {
			left: -2px;
			top: var(--styleshift-corner-size);
			bottom: var(--styleshift-corner-size);
			width: var(--styleshift-handle-thickness);
			cursor: ew-resize;
		}

		&.nw,
		&.ne,
		&.se,
		&.sw {
			width: var(--styleshift-corner-size);
			height: var(--styleshift-corner-size);
			z-index: 101;
			background: transparent;

			&:hover,
			&.active {
				background:
					linear-gradient(
							to var(--styleshift-corner-h-dir),
							var(--styleshift-glow-color) 35%,
							color-mix(in srgb, var(--styleshift-glow-color) 45%, transparent) 70%,
							transparent
						)
						var(--styleshift-corner-h-pos) / 100% 5px no-repeat,
					linear-gradient(
							to var(--styleshift-corner-v-dir),
							var(--styleshift-glow-color) 35%,
							color-mix(in srgb, var(--styleshift-glow-color) 45%, transparent) 70%,
							transparent
						)
						var(--styleshift-corner-v-pos) / 5px 100% no-repeat;
				box-shadow: none;
				filter: drop-shadow(0 0 6px var(--styleshift-glow-color));
				opacity: 1;
				z-index: 102;
			}
		}

		&.nw {
			top: -2px;
			left: -2px;
			border-top-left-radius: inherit;
			--styleshift-corner-h-dir: right;
			--styleshift-corner-h-pos: top left;
			--styleshift-corner-v-dir: bottom;
			--styleshift-corner-v-pos: top left;
			cursor: nwse-resize;
		}
		&.ne {
			top: -2px;
			right: -2px;
			border-top-right-radius: inherit;
			--styleshift-corner-h-dir: left;
			--styleshift-corner-h-pos: top right;
			--styleshift-corner-v-dir: bottom;
			--styleshift-corner-v-pos: top right;
			cursor: nesw-resize;
		}
		&.se {
			bottom: -2px;
			right: -2px;
			border-bottom-right-radius: inherit;
			--styleshift-corner-h-dir: left;
			--styleshift-corner-h-pos: bottom right;
			--styleshift-corner-v-dir: top;
			--styleshift-corner-v-pos: bottom right;
			cursor: nwse-resize;
		}
		&.sw {
			bottom: -2px;
			left: -2px;
			border-bottom-left-radius: inherit;
			--styleshift-corner-h-dir: right;
			--styleshift-corner-h-pos: bottom left;
			--styleshift-corner-v-dir: top;
			--styleshift-corner-v-pos: bottom left;
			cursor: nesw-resize;
		}
	}
</style>
