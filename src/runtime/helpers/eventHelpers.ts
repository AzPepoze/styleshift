/**
 * Applies drag-and-drop functionality to an element.
 *
 * @param {HTMLElement} dragObject - The handle or element that initiates the drag.
 * @param {HTMLElement} target - The element that actually moves.
 *
 * @example
 * applyDrag(titleBar, windowContainer);
 */
export function applyDrag(dragObject: HTMLElement, target: HTMLElement): void {
	let isDragging = false;
	let startX = 0;
	let startY = 0;
	let initialTargetX = 0;
	let initialTargetY = 0;

	dragObject.addEventListener("mousedown", function (event) {
		isDragging = true;
		startX = event.clientX;
		startY = event.clientY;

		const rect = target.getBoundingClientRect();
		initialTargetX = rect.left;
		initialTargetY = rect.top;

		event.preventDefault();
	});

	document.addEventListener("mousemove", function (event) {
		if (!isDragging) return;

		const deltaX = event.clientX - startX;
		const deltaY = event.clientY - startY;

		target.style.translate = `${initialTargetX + deltaX}px ${initialTargetY + deltaY}px`;

		const parent = target.parentElement;
		if (parent) {
			parent.style.justifyContent = "start";
			parent.style.alignItems = "start";
		}
	});

	document.addEventListener("mouseup", function () {
		if (!isDragging) return;
		isDragging = false;
	});
}

/**
 * Directly updates the translation position of an element during a drag event.
 *
 * @param {HTMLElement} element - The element to move.
 * @param {MouseEvent} event - The current mouse event.
 * @param {number} offsetX - The initial X offset from the element's origin.
 * @param {number} offsetY - The initial Y offset from the element's origin.
 *
 * @example
 * updateDragPosition(el, mouseEvent, 50, 50);
 */
export function updateDragPosition(element: HTMLElement, event: MouseEvent, offsetX: number, offsetY: number): void {
	element.style.translate = `${event.clientX - offsetX}px ${event.clientY - offsetY}px`;
}

/**
 * Returns a promise that resolves on the next animation frame.
 * Useful for ensuring DOM updates are processed.
 *
 * @returns {Promise<boolean>}
 *
 * @example
 * await waitOneFrame();
 * // DOM should be updated now
 */
export function waitOneFrame(): Promise<boolean> {
	return new Promise((resolve) => {
		requestAnimationFrame(() => {
			resolve(true);
		});
	});
}

/**
 * Inserts a new DOM node immediately after an existing node.
 *
 * @param {Node} newNode - The node to insert.
 * @param {Node} existingNode - The reference node.
 * @param {Node} [parentNode] - Optional parent node if existingNode's parent is not accessible.
 *
 * @example
 * insertAfter(newDiv, oldDiv);
 */
export function insertAfter(newNode: Node, existingNode: Node, parentNode?: Node): void {
	(existingNode.parentNode || parentNode).insertBefore(newNode, existingNode.nextSibling);
}

/**
 * Formats a number or string into a comma-separated thousands string.
 *
 * @param {number | string} x - The number to format.
 * @returns {string} The formatted string (e.g., "1,234,567").
 *
 * @example
 * const formatted = numberWithCommas(1000000); // "1,000,000"
 */
export function numberWithCommas(x: number | string) {
	return x.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}
