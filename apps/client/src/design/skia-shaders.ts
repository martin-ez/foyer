import { coatWith, noise, paper, partsOfCoat, settle, valueNames } from "./paint-shaders";

/** The most coats a painting can have here, since Skia's language needs to know it beforehand. The
 *  widest iPad's take about 60. */
export const mostCoats = 72;

const given = partsOfCoat.map((part) => `, vec4 ${part}`).join("");
const passed = partsOfCoat.map((part) => `, ${part}`).join("");
const coatAtIndex = partsOfCoat
  .map((_, part) => `, coats[at * ${partsOfCoat.length} + ${part}]`)
  .join("");
const within = `coats[at * ${partsOfCoat.length} + ${partsOfCoat.indexOf("vWithin")}]`;

const textures = `
uniform shader noise;
uniform shader tile;
vec4 noiseAt(vec2 at) {
  return noise.eval(at * 256.);
}
float paperAt(vec2 pixel) {
  return tile.eval(pixel).r;
}
`;

/** Paints a whole painting in one pass: each pixel goes through all the coats, then settles into the
 *  paper. A picture of the coats in between would only have 8 bits a colour. */
export const paintShader = `
uniform float uSoaked, uOpacity, uCount, ${valueNames.join(", ")};
uniform vec4 coats[${mostCoats * partsOfCoat.length}];
${textures}${noise}${coatWith(given, passed)}${settle}
vec4 main(vec2 pixel) {
  vec2 place = pixel * uPixel;
  vec3 taken = vec3(0.);
  for (int at = 0; at < ${mostCoats}; at++) {
    if (float(at) >= uCount) break;
    vec4 within = ${within};
    if (place.x < within.x || place.y < within.y || place.x >= within.z || place.y >= within.w) continue;
    vec4 coat = coatAt(place, pixel${coatAtIndex});
    taken = coat.rgb + taken * (1. - coat.a);
  }
  return settledAt(taken, pixel) * uOpacity;
}`;

const cornerOf = `
uniform shader noise;
uniform float uPoint, uIsDark;
vec4 cornerOf(vec2 cell, float cells) {
  return noise.eval(mod(cell, cells) + .5);
}
`;

/** Makes a tile of the paper's hills and valleys, 256 points each way, that repeats. */
export const paperShader = `${cornerOf}${paper}
vec4 main(vec2 pixel) {
  return vec4(vec3(hillsAt(pixel * uPoint)), 1.);
}`;

/** Draws the same tile as the paper looks. */
export const grainShader = `${cornerOf}${paper}
vec4 main(vec2 pixel) {
  return grainAt(pixel * uPoint, uIsDark > 0.);
}`;
