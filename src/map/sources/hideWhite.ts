// Makes the white of a layer see-through. Pictures from servers without CORS may not be read, so this cannot be
// done pixel by pixel; an SVG filter on the layer's canvas can, since only the browser sees the result.
import type RenderEvent from "ol/render/Event";
import type TileLayer from "ol/layer/Tile";

const ID = "cw-hide-white";
// Three steps: the picture at full strength; how far each pixel is from white, by its green (white has all of it,
// the reds and black of these palettes hardly any); then the picture again where that says so, so that the
// layer's own opacity still counts.
const FILTER = `<filter id="${ID}" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">
<feComponentTransfer><feFuncA type="linear" slope="1000"/></feComponentTransfer>
<feColorMatrix values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 -8 0 8 0" result="mask"/>
<feComposite in="SourceGraphic" in2="mask" operator="in"/></filter>`;

/** The layer needs its own `className`, so that nothing else is on its canvas. */
export function hideWhite(layer: TileLayer): void {
  if (!document.getElementById(ID)) {
    const host = document.createElement("div");
    host.setAttribute("aria-hidden", "true");
    host.style.cssText = "position:absolute;width:0;height:0;overflow:hidden";
    host.innerHTML = `<svg width="0" height="0" focusable="false">${FILTER}</svg>`;
    document.body.append(host);
  }
  layer.on("postrender", (e: RenderEvent) => {
    const canvas = e.context?.canvas;
    if (canvas instanceof HTMLCanvasElement) canvas.style.filter = `url(#${ID})`;
  });
}
