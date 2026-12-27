import {
  coatWith,
  easing,
  paper,
  partsOfCoat,
  repeating,
  settle,
  valueNames,
} from "./paint-shaders";

const start = `#version 300 es
precision highp float;
precision highp int;
`;

const given = partsOfCoat.map((part) => part.replace("v", "a"));

const told = `
uniform float uSoaked, ${valueNames.join(", ")};
`;

const noiseAt = `
uniform sampler2D uNoise;
vec4 noiseAt(vec2 at) {
  return texture(uNoise, at);
}
`;

const paperAt = `
uniform sampler2D uPaper;
float paperAt(vec2 pixel) {
  return texelFetch(uPaper, ivec2(pixel) % textureSize(uPaper, 0), 0).r;
}
vec2 fromTheTop() {
  return vec2(gl_FragCoord.x, uRows - gl_FragCoord.y);
}
`;

const cornerOf = `
uniform sampler2D uNoise;
vec4 cornerOf(ivec2 cell, int cells) {
  return texelFetch(uNoise, (cell % cells + cells) % cells, 0);
}
`;

/** Places a rectangle over all of what's painted. */
export const wholeVertex = `${start}
layout(location = 0) in vec2 corner;
void main() {
  gl_Position = vec4(corner * 2. - 1., 0., 1.);
}`;

/** Places each coat over the part of the painting it can reach. */
export const coatVertex = `${start}${told}
layout(location = 0) in vec2 corner;
${given.map((name, at) => `layout(location = ${at + 1}) in vec4 ${name};`).join("\n")}
flat out vec4 ${partsOfCoat.join(", ")};
out vec2 vAt;
void main() {
${partsOfCoat.map((part, at) => `  ${part} = ${given[at]};`).join("\n")}
  vec2 size = vec2(uWide, uTall);
  vAt = clamp(mix(aWithin.xy, aWithin.zw, corner), vec2(0.), size);
  vec2 place = vAt / size * 2. - 1.;
  gl_Position = vec4(place.x, -place.y, 0., 1.);
}`;

/** Lays one coat. */
export const coatFragment = `${start}${told}
flat in vec4 ${partsOfCoat.join(", ")};
in vec2 vAt;
out vec4 taken;
${noiseAt}${paperAt}${coatWith()}
void main() {
  taken = coatAt(vAt, fromTheTop());
}`;

/** Settles all the coats into the paper. */
export const settleFragment = `${start}${told}
uniform sampler2D uCoats;
out vec4 colour;
${noiseAt}${paperAt}${settle}
void main() {
  colour = settledAt(texelFetch(uCoats, ivec2(gl_FragCoord.xy), 0).rgb, fromTheTop());
}`;

/** Makes a tile of the paper's hills and valleys, 256 points each way, that repeats. */
export const paperFragment = `${start}
uniform float uPoint;
out vec4 height;
${cornerOf}${easing}${repeating}${paper}
void main() {
  height = vec4(hillsAt(gl_FragCoord.xy * uPoint), 0., 0., 1.);
}`;

/** Draws the same tile as the paper looks. */
export const grainFragment = `${start}
uniform float uPoint, uIsDark;
out vec4 colour;
${cornerOf}${easing}${repeating}${paper}
void main() {
  colour = grainAt(vec2(gl_FragCoord.x * uPoint, 256. - gl_FragCoord.y * uPoint), uIsDark > 0.);
}`;
