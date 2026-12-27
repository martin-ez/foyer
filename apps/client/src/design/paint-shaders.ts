/** What WebGL and Metal both run to paint a watercolour, in the words GLSL and Metal's language
 *  share. Each language adds what they differ in: how the numbers and the textures reach these
 *  functions, and `noiseAt`, `paperAt` and `cornerOf`, which read the textures. */

/** The numbers a whole painting is told, by the names the shaders know them by. How much of it has
 *  soaked in, `uSoaked`, comes beside them, since it changes while the rest stays. */
export const valueNames = [
  "uWide",
  "uTall",
  "uPixel",
  "uWet",
  "uRims",
  "uRough",
  "uReach",
  "uStrength",
  "uGrain",
  "uIsDab",
  "uIsDark",
  "uPoint",
  "uRows",
] as const;

/** What each coat is told, four numbers under each name. */
export const partsOfCoat = [
  "vCoat",
  "vShape",
  "vMoreShape",
  "vPigment",
  "vOtherPigment",
  "vOffset",
  "vWithin",
] as const;

/** `eased` eases from one place in the noise to the next. */
export const easing = `
vec2 eased(vec2 share) {
  return share * share * share * (share * (share * 6. - 15.) + 10.);
}
`;

const noise = `${easing}
vec2 turned(vec2 p) {
  return vec2(.8 * p.x + .6 * p.y, .8 * p.y - .6 * p.x);
}
vec4 noiseOf(vec2 p) {
  vec2 cell = floor(p);
  return noiseAt((cell + eased(p - cell) + .5) / 256.);
}
`;

/** `coatAt` lays one coat: how much light its pigment takes at a place on the paper, and for a
 *  bloom, how much of the paint under it goes. A language whose functions can't find what a coat is
 *  told around them has it `given` as more parameters, and `passed` on. */
export const coatWith = (given = "", passed = "") => `${noise}
float hill(vec2 p${given}) {
  float bottom = vShape.x, lean = vShape.y, tall = vShape.z, often = vShape.w, phase = vMoreShape.x;
  float line = sin(p.x * often + phase) + .4 * sin(p.x * often * 2.3 + phase * 2.);
  return bottom - p.y + lean * p.x + tall * line;
}
float oval(vec2 p${given}) {
  vec2 from = p - vShape.xy;
  from.y += from.x * vMoreShape.y;
  return vMoreShape.x * (1. - length(from / vShape.zw));
}
float ribbon(vec2 p${given}) {
  float down = vShape.x, tall = vShape.y, often = vShape.z, phase = vShape.w, thick = vMoreShape.x;
  float middle = down + sin(p.x * often + phase) * tall;
  return thick * (1. + .5 * sin(p.x * .9 + phase)) - abs(p.y - middle);
}
float stroke(vec2 p${given}) {
  float across = p.x - vShape.x + vShape.z * (p.y - .3);
  return min(vShape.y - abs(across), vShape.w - p.y);
}
float depthIn(vec2 p${given}) {
  int kind = int(vCoat.x);
  return kind == 0 ? hill(p${passed}) : kind == 1 ? oval(p${passed}) : kind == 2 ? ribbon(p${passed}) : stroke(p${passed});
}

vec4 coatAt(vec2 at, vec2 pixel${given}) {
  vec4 nothing = vec4(0.);
  float strength = vCoat.y, edgeOfCoat = vCoat.z, size = abs(vCoat.w) * uRough;
  bool lifts = vCoat.w < 0., isDab = uIsDab > 0.;
  vec2 p = vec2(at.x, at.y / uReach);
  vec2 offset = vOffset.xy, aside = vOffset.yx;
  if (depthIn(p${passed}) < -.6 * size - .03) return nothing;
  vec4 broad = noiseOf(p * 1.25 + offset);
  vec4 bends = noiseOf(turned(p) * 3.1 + aside + 7.);
  vec4 ripples = noiseOf(p * 8.3 + offset + 3.);
  vec2 bent = (broad.xy - .5) * .36 + (bends.xy - .5) * .2 + (ripples.xy - .5) * .075;
  float depth = depthIn(p + bent * size${passed});
  if (depth < -.24 * size - .03) return nothing;

  vec4 fine = noiseOf(turned(p) * 21. + offset);
  vec4 finer = noiseOf(p * 55. + aside);
  vec4 finest = noiseOf(turned(p) * 131. + offset);
  float tooth = paperAt(pixel) - .5;
  float dried = smoothstep(.55, 1., uSoaked);
  float wet = isDab ? 1. : clamp(uWet + vOtherPigment.w * .6 + (broad.z - .5) * 2.1, 0., 1.);
  float dry = 1. - uSoaked;
  depth -= dry * dry * (.18 + .5 * bends.y) * (isDab ? .6 : 1.);
  wet = mix(1., wet, .35 + .65 * dried);

  if (lifts) {
    vec4 lobes = noiseOf(p * 6. + offset);
    vec4 lobules = noiseOf(turned(p) * 13. + offset + 11.);
    vec4 crinkles = abs(2. * vec4(lobes.w, lobules.y, fine.y, finer.y) - 1.);
    depth += (dot(crinkles, vec4(.12, .06, .03, .014)) - .1) * size * 1.3 + tooth * .006;
    float blur = max(uPixel * 1.5, .006);
    float body = smoothstep(-blur, blur * 2., depth) * (.45 + .55 * exp(-max(depth, 0.) / .16));
    float outside = exp(-max(-depth, 0.) / .05) * step(depth, 0.) * .45;
    float rim = (exp(-abs(depth) / .009) * 1.1 + outside) * (.25 + 1.4 * bends.w);
    vec3 pigment = mix(vPigment.rgb, vOtherPigment.rgb, .5) * (.4 + .6 * uRims);
    float gone = body * (.72 - .25 * bends.z) * smoothstep(.2, .9, uSoaked);
    return vec4(pigment * rim * .17 * dried, gone);
  }

  vec4 tears = vec4(ripples.z, fine.x, finer.x, finest.x) - .5;
  float torn = dot(tears, vec4(.075, .036, .016, .008));
  depth += (torn + tooth * .012 * (1. - wet)) * size * 2.;
  if (depth <= 0.) return nothing;
  float soft = .007 + wet * wet * (isDab ? .5 : .42) + vPigment.w * wet * 1.4;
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
  return vec4(pigment * (body * flow * drained + edge) * strength, 0.);
}
`;

/** `settledAt` settles what all the coats have `taken` at a pixel into the paper, and makes it a
 *  colour over it, multiplied by its alpha. */
export const settle = `${noise}
vec4 settledAt(vec3 taken, vec2 pixel) {
  float most = max(taken.r, max(taken.g, taken.b));
  if (most == 0.) return vec4(0.);
  bool isDark = uIsDark > 0.;
  vec2 point = pixel * uPoint;
  float left = min(1., (1. - pixel.y / uRows) / .6);
  float fade = uIsDab > 0. ? 1. : left * left * (3. - 2. * left);
  float clump = noiseOf(turned(point) / 13. + 3.).x;
  float drift = noiseOf(point / 70. + 31.).y;
  float grain = uGrain * (.4 + .6 * uSoaked);
  float amount = grain * (.25 + 1.1 * drift) * (.7 + .6 * clump);
  float valley = .5 - paperAt(pixel);
  float thick = min(1., most * 2.2);
  float settles = 1. + valley * (valley > 0. ? 2.1 : 1.15) * amount * (1.15 - .5 * thick);
  vec3 light = exp(-taken * fade * uStrength * settles);
  float covers = 1. - min(light.r, min(light.g, light.b));
  vec3 share = covers > .0005 ? (light - 1. + covers) / covers : vec3(1.);
  float alpha = min(1., covers * (isDark ? 1.3 : 1.));
  vec3 paint = isDark ? .5 + .5 * share : vec3(.984, .973, .945) * share;
  float dither = fract(52.9829189 * fract(dot(pixel, vec2(.06711056, .00583715)))) - .5;
  vec4 colour = clamp(vec4(paint * alpha, alpha) + dither / 255., vec4(0.), vec4(1.));
  return vec4(min(colour.rgb, vec3(colour.a)), colour.a);
}
`;

/** What the paper is made of, which repeats every so many `cells`. It reads the noise with
 *  `cornerOf`. */
export const repeating = `
vec4 repeating(vec2 p, int cells) {
  ivec2 cell = ivec2(floor(p));
  vec2 share = eased(p - floor(p));
  vec4 above = mix(cornerOf(cell, cells), cornerOf(cell + ivec2(1, 0), cells), share.x);
  vec4 below = mix(cornerOf(cell + ivec2(0, 1), cells), cornerOf(cell + 1, cells), share.x);
  return mix(above, below, share.y);
}
`;

/** `hillsAt` is how high the paper is at a point, from 0 to 1, and `grainAt` how it looks there, lit
 *  from the top left. Both repeat every 256 points. */
export const paper = `
float hillsAt(vec2 point) {
  vec2 aside = repeating(point / 8., 32).xy - .5;
  float height = repeating(point / 4. + aside * .9, 64).x * .32
    + repeating(point / 2. + aside * 1.6 + 17., 64).y * .36
    + repeating(point + aside * 2. + 5., 64).z * .22
    + repeating(point * 2. + 9., 64).w * .1;
  return clamp((height - .5) * 1.85 + .5, 0., 1.);
}
vec4 grainAt(vec2 point, bool isDark) {
  float height = hillsAt(point);
  float slope = hillsAt(point - vec2(.55, .75)) - height;
  float mottle = repeating(point / 32., 8).x * .6 + repeating(point / 16. + 3., 16).y * .4;
  float shade = .02 + slope * .05 + (.5 - height) * .03 + (mottle - .5) * .02;
  float alpha = clamp(shade, 0., .12) * (isDark ? .8 : 1.);
  return vec4((isDark ? vec3(.93, .88, .78) : vec3(.36, .29, .17)) * alpha, alpha);
}
`;
