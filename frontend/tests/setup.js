// jsdom lacks a few layout APIs that ProseMirror calls when scrolling or placing the cursor.
const rect = { x: 0, y: 0, top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0, toJSON() {} };
if (!Range.prototype.getClientRects) Range.prototype.getClientRects = () => [];
if (!Range.prototype.getBoundingClientRect) Range.prototype.getBoundingClientRect = () => rect;
if (!document.elementFromPoint) document.elementFromPoint = () => null;
if (!Element.prototype.scrollIntoView) Element.prototype.scrollIntoView = () => {};
