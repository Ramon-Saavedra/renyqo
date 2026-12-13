// Serialized by Playwright: keep DOM/color helpers inside this function.
// Measures source-over backgrounds and group opacity, including inactive rows.
export function identityInkMeasurement(element, palette) {
  const ink = element.parentElement;
  const svg = ink.querySelector("svg");
  const original = ink.style.cssText;
  const rgb = (value) => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 1;
    const context = canvas.getContext("2d");
    context.fillStyle = value;
    context.fillRect(0, 0, 1, 1);
    const pixel = [...context.getImageData(0, 0, 1, 1).data];
    return [pixel[0], pixel[1], pixel[2], pixel[3] / 255];
  };
  const over = (top, bottom) => {
    const alpha = top[3] + bottom[3] * (1 - top[3]);
    return [0, 1, 2]
      .map((i) =>
        alpha
          ? (top[i] * top[3] + bottom[i] * bottom[3] * (1 - top[3])) / alpha
          : 0,
      )
      .concat(alpha);
  };
  const luminance = (values) =>
    values
      .slice(0, 3)
      .map((v) => {
        v /= 255;
        return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
      })
      .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
  const measure = () => {
    const color = getComputedStyle(element).color;
    let foreground = rgb(color),
      background = [0, 0, 0, 0],
      opacity = 1;
    for (let node = element; node; node = node.parentElement) {
      const style = getComputedStyle(node),
        surface = rgb(style.backgroundColor),
        alpha = Number(style.opacity);
      foreground = over(foreground, surface);
      background = over(background, surface);
      foreground[3] *= alpha;
      background[3] *= alpha;
      opacity *= alpha;
    }
    foreground = over(foreground, [255, 255, 255, 1]);
    background = over(background, [255, 255, 255, 1]);
    const text = luminance(foreground),
      surface = luminance(background);
    const bounds = element.getBoundingClientRect();
    return {
      color,
      stroke: getComputedStyle(svg).stroke,
      contrast:
        (Math.max(text, surface) + 0.05) / (Math.min(text, surface) + 0.05),
      opacity,
      foreground,
      background,
      fill: svg.getAttribute("fill"),
      hidden: svg.getAttribute("aria-hidden"),
      bounds: {
        x: bounds.x,
        y: bounds.y,
        width: bounds.width,
        height: bounds.height,
        right: bounds.right,
        bottom: bounds.bottom,
      },
    };
  };
  try {
    if (!palette) return measure();
    return palette.ids.map((id) => {
      ink.style.setProperty("--member-ink-light", palette.inks[id].light);
      ink.style.setProperty("--member-ink-dark", palette.inks[id].dark);
      return { id, ...measure() };
    });
  } finally {
    ink.style.cssText = original;
  }
}
