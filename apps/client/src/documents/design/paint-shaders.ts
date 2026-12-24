const start = `#version 300 es
precision highp float;
precision highp int;
`;

const easing = `
vec2 eased(vec2 share) {
  return share * share * share * (share * (share * 6. - 15.) + 10.);
}
`;

const noise = `${easing}
uniform sampler2D uNoise;
const mat2 turned = mat2(.8, -.6, .6, .8);
vec4 noiseOf(vec2 p) {
  vec2 cell = floor(p);
  return texture(uNoise, (cell + eased(p - cell) + .5) / 256.);
}
`;

const paperHeight = `
uniform sampler2D uPaper;
uniform int uPaperSide;
float paperAt(vec2 pixel) {
  ivec2 at = ivec2(pixel) % uPaperSide;
  return texelFetch(uPaper, at, 0).r;
}
`;

/** Places a rectangle over all of what's painted. */
export const wholeVertex = `${start}
layout(location = 0) in vec2 corner;
void main() {
  gl_Position = vec4(corner * 2. - 1., 0., 1.);
}`;

/** Places each coat over the part of the painting it can reach. */
export const coatVertex = `${start}
layout(location = 0) in vec2 corner;
layout(location = 1) in vec4 aCoat;
layout(location = 2) in vec4 aShape;
layout(location = 3) in vec4 aMoreShape;
layout(location = 4) in vec4 aPigment;
layout(location = 5) in vec4 aOtherPigment;
layout(location = 6) in vec4 aOffset;
layout(location = 7) in vec4 aWithin;
uniform vec2 uSize;
flat out vec4 vCoat;
flat out vec4 vShape;
flat out vec4 vMoreShape;
flat out vec4 vPigment;
flat out vec4 vOtherPigment;
flat out vec2 vOffset;
out vec2 vAt;
void main() {
  vAt = clamp(mix(aWithin.xy, aWithin.zw, corner), vec2(0.), uSize);
  vCoat = aCoat;
  vShape = aShape;
  vMoreShape = aMoreShape;
  vPigment = aPigment;
  vOtherPigment = aOtherPigment;
  vOffset = aOffset.xy;
  vec2 place = vAt / uSize * 2. - 1.;
  gl_Position = vec4(place.x, -place.y, 0., 1.);
}`;

/** Lays one coat: how much light its pigment takes at each pixel, and for a bloom, how much of the
 *  paint under it goes. */
export const coatFragment = `${start}
uniform float uWet, uRough, uReach, uPixel, uSoaked, uRims, uRows;
uniform bool uIsDab;
flat in vec4 vCoat;
flat in vec4 vShape;
flat in vec4 vMoreShape;
flat in vec4 vPigment;
flat in vec4 vOtherPigment;
flat in vec2 vOffset;
in vec2 vAt;
out vec4 taken;
${noise}${paperHeight}
float hill(vec2 p) {
  float bottom = vShape.x, lean = vShape.y, tall = vShape.z, often = vShape.w, phase = vMoreShape.x;
  float line = sin(p.x * often + phase) + .4 * sin(p.x * often * 2.3 + phase * 2.);
  return bottom - p.y + lean * p.x + tall * line;
}
float oval(vec2 p) {
  vec2 from = p - vShape.xy;
  from.y += from.x * vMoreShape.y;
  return vMoreShape.x * (1. - length(from / vShape.zw));
}
float ribbon(vec2 p) {
  float down = vShape.x, tall = vShape.y, often = vShape.z, phase = vShape.w, thick = vMoreShape.x;
  float middle = down + sin(p.x * often + phase) * tall;
  return thick * (1. + .5 * sin(p.x * .9 + phase)) - abs(p.y - middle);
}
float stroke(vec2 p) {
  float across = p.x - vShape.x + vShape.z * (p.y - .3);
  return min(vShape.y - abs(across), vShape.w - p.y);
}
float depthIn(vec2 p) {
  int kind = int(vCoat.x);
  return kind == 0 ? hill(p) : kind == 1 ? oval(p) : kind == 2 ? ribbon(p) : stroke(p);
}

void main() {
  float strength = vCoat.y, edgeOfCoat = vCoat.z, size = abs(vCoat.w) * uRough;
  bool lifts = vCoat.w < 0.;
  vec2 p = vec2(vAt.x, vAt.y / uReach);
  if (depthIn(p) < -.6 * size - .03) discard;
  vec4 broad = noiseOf(p * 1.25 + vOffset);
  vec4 bends = noiseOf(turned * p * 3.1 + vOffset.yx + 7.);
  vec4 ripples = noiseOf(p * 8.3 + vOffset + 3.);
  vec2 bent = (broad.xy - .5) * .36 + (bends.xy - .5) * .2 + (ripples.xy - .5) * .075;
  float depth = depthIn(p + bent * size);
  if (depth < -.24 * size - .03) discard;

  vec4 fine = noiseOf(turned * p * 21. + vOffset);
  vec4 finer = noiseOf(p * 55. + vOffset.yx);
  vec4 finest = noiseOf(turned * p * 131. + vOffset);
  float tooth = paperAt(vec2(gl_FragCoord.x, uRows - gl_FragCoord.y)) - .5;
  float dried = smoothstep(.55, 1., uSoaked);
  float wet = uIsDab ? 1. : clamp(uWet + vOtherPigment.w * .6 + (broad.z - .5) * 2.1, 0., 1.);
  float dry = 1. - uSoaked;
  depth -= dry * dry * (.18 + .5 * bends.y) * (uIsDab ? .6 : 1.);
  wet = mix(1., wet, .35 + .65 * dried);

  if (lifts) {
    vec4 lobes = noiseOf(p * 6. + vOffset);
    vec4 lobules = noiseOf(turned * p * 13. + vOffset + 11.);
    vec4 crinkles = abs(2. * vec4(lobes.w, lobules.y, fine.y, finer.y) - 1.);
    depth += (dot(crinkles, vec4(.12, .06, .03, .014)) - .1) * size * 1.3 + tooth * .006;
    float blur = max(uPixel * 1.5, .006);
    float body = smoothstep(-blur, blur * 2., depth) * (.45 + .55 * exp(-max(depth, 0.) / .16));
    float outside = exp(-max(-depth, 0.) / .05) * step(depth, 0.) * .45;
    float rim = (exp(-abs(depth) / .009) * 1.1 + outside) * (.25 + 1.4 * bends.w);
    vec3 pigment = mix(vPigment.rgb, vOtherPigment.rgb, .5) * (.4 + .6 * uRims);
    float gone = body * (.72 - .25 * bends.z) * smoothstep(.2, .9, uSoaked);
    taken = vec4(pigment * rim * .17 * dried, gone);
    return;
  }

  vec4 tears = vec4(ripples.z, fine.x, finer.x, finest.x) - .5;
  float torn = dot(tears, vec4(.075, .036, .016, .008));
  depth += (torn + tooth * .012 * (1. - wet)) * size * 2.;
  if (depth <= 0.) discard;
  float soft = .007 + wet * wet * (uIsDab ? .5 : .42) + vPigment.w * wet * 1.4;
  float into = depth / soft;
  float feather = (bends.z - .5) * .5 + (ripples.w - .5) * .3 + (fine.w - .5) * .12;
  float shallow = min(1., into);
  float body = clamp(into + feather * wet * shallow * (1. - shallow) * 2., 0., 1.);
  body = body * body * (3. - 2. * body);
  float crisp = (1. - wet) * sqrt(1. - wet);
  float rise = smoothstep(0., max(uPixel * 1.5, .006), depth);
  float line = exp(-depth / .0075) * 1.7 + exp(-depth / .04) * .42;
  float gathers = .2 + 1.6 * bends.w * bends.w + .5 * ripples.z;
  float edge = uRims * dried * edgeOfCoat * crisp * rise * line * gathers;
  float flow = .5 + broad.w * .35 + bends.w * .4 + ripples.y * .18 + fine.z * .07;
  float drained = 1. - .3 * crisp * exp(-abs(depth - .06) / .05);
  float share = broad.w * .45 + bends.x * .4 + ripples.x * .15;
  vec3 pigment = mix(vPigment.rgb, vOtherPigment.rgb, smoothstep(.32, .68, share));
  taken = vec4(pigment * (body * flow * drained + edge) * strength, 0.);
}`;

/** Settles all the coats into the paper, and makes them a colour over it. */
export const settleFragment = `${start}
uniform sampler2D uCoats;
uniform vec2 uPixels;
uniform float uPoint, uStrength, uGrain;
uniform bool uIsDab, uIsDark;
out vec4 colour;
${noise}${paperHeight}
void main() {
  vec2 pixel = vec2(gl_FragCoord.x, uPixels.y - gl_FragCoord.y);
  vec2 point = pixel * uPoint;
  vec3 taken = texelFetch(uCoats, ivec2(gl_FragCoord.xy), 0).rgb;
  if (taken == vec3(0.)) {
    colour = vec4(0.);
    return;
  }
  float left = min(1., (1. - pixel.y / uPixels.y) / .6);
  float fade = uIsDab ? 1. : left * left * (3. - 2. * left);
  float clump = noiseOf(turned * point / 13. + 3.).x;
  float drift = noiseOf(point / 70. + 31.).y;
  float amount = uGrain * (.25 + 1.1 * drift) * (.7 + .6 * clump);
  float valley = .5 - paperAt(pixel);
  float thick = min(1., max(taken.r, max(taken.g, taken.b)) * 2.2);
  float settles = 1. + valley * (valley > 0. ? 2.1 : 1.15) * amount * (1.15 - .5 * thick);
  vec3 light = exp(-taken * fade * uStrength * settles);
  float covers = 1. - min(light.r, min(light.g, light.b));
  vec3 share = covers > .0005 ? (light - 1. + covers) / covers : vec3(1.);
  float alpha = min(1., covers * (uIsDark ? 1.3 : 1.));
  vec3 paint = uIsDark ? .5 + .5 * share : vec3(.984, .973, .945) * share;
  float dither = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) - .5;
  colour = clamp(vec4(paint * alpha, alpha) + dither / 255., 0., 1.);
  colour.rgb = min(colour.rgb, colour.a);
}`;

const paperHills = `
uniform sampler2D uNoise;
uniform float uPoint;
vec4 cornerOf(ivec2 cell, int cells) {
  return texelFetch(uNoise, (cell % cells + cells) % cells, 0);
}
vec4 repeating(vec2 p, int cells) {
  ivec2 cell = ivec2(floor(p));
  vec2 share = eased(p - floor(p));
  vec4 above = mix(cornerOf(cell, cells), cornerOf(cell + ivec2(1, 0), cells), share.x);
  vec4 below = mix(cornerOf(cell + ivec2(0, 1), cells), cornerOf(cell + 1, cells), share.x);
  return mix(above, below, share.y);
}
float hillsAt(vec2 point) {
  vec2 aside = repeating(point / 8., 32).xy - .5;
  float height = repeating(point / 4. + aside * .9, 64).x * .32
    + repeating(point / 2. + aside * 1.6 + 17., 64).y * .36
    + repeating(point + aside * 2. + 5., 64).z * .22
    + repeating(point * 2. + 9., 64).w * .1;
  return clamp((height - .5) * 1.85 + .5, 0., 1.);
}
`;

/** Makes a tile of the paper's hills and valleys, 256 points each way, that repeats. */
export const paperFragment = `${start}
out vec4 height;
${easing}${paperHills}
void main() {
  height = vec4(hillsAt(gl_FragCoord.xy * uPoint), 0., 0., 1.);
}`;

/** Draws the same tile as the paper looks, lit from the top left. */
export const grainFragment = `${start}
uniform bool uIsDark;
out vec4 colour;
${easing}${paperHills}
void main() {
  vec2 point = vec2(gl_FragCoord.x * uPoint, 256. - gl_FragCoord.y * uPoint);
  float height = hillsAt(point);
  float slope = hillsAt(point - vec2(.55, .75)) - height;
  float mottle = repeating(point / 32., 8).x * .6 + repeating(point / 16. + 3., 16).y * .4;
  float shade = .02 + slope * .05 + (.5 - height) * .03 + (mottle - .5) * .02;
  float alpha = clamp(shade, 0., .12) * (uIsDark ? .8 : 1.);
  colour = vec4((uIsDark ? vec3(.93, .88, .78) : vec3(.36, .29, .17)) * alpha, alpha);
}`;
