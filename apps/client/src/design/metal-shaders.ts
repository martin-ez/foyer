import {
  coatWith,
  easing,
  paper,
  partsOfCoat,
  repeating,
  settle,
  valueNames,
} from "./paint-shaders";

const told = (struct: string, names: readonly string[]) =>
  names.map((name) => `#define ${name} ${struct}->${name}`).join("\n");

const reads = `
  constant Values* values;
  float uSoaked;
  texture2d<float> noise;
  texture2d<float> tile;
  vec4 noiseAt(vec2 at) {
    return noise.sample(repeats, at);
  }
  float paperAt(vec2 pixel) {
    return tile.read(uint2(pixel) % tile.get_width()).r;
  }
`;

/** Everything the iPad paints with, for Metal to build as Foyer starts: the functions the web runs
 *  too, inside structs that hold what WebGL has them find around them. */
export const metalShaders = `
#include <metal_stdlib>
using namespace metal;

typedef float2 vec2;
typedef float3 vec3;
typedef float4 vec4;
typedef int2 ivec2;

constexpr sampler repeats(address::repeat, filter::linear);

struct Values {
  float ${valueNames.join(", ")};
};

struct Coat {
  vec4 ${partsOfCoat.join(", ")};
};

struct Corner {
  vec4 place [[position]];
  vec2 at;
  uint coat [[flat]];
};

struct Place {
  vec4 at [[position]];
};

vec2 cornerOfAll(uint corner) {
  return vec2(float(corner & 1), float(corner >> 1));
}

struct Paper {
  texture2d<float> noise;
  vec4 cornerOf(ivec2 cell, int cells) {
    return noise.read(uint2((cell % cells + cells) % cells));
  }
${easing}${repeating}${paper}
};

${told("values", valueNames)}
${told("coat", partsOfCoat)}

struct Laid {
  constant Coat* coat;
${reads}
${coatWith()}
};

struct Settled {
${reads}
${settle}
};

vertex Place wholeVertex(uint corner [[vertex_id]]) {
  return { vec4(cornerOfAll(corner) * 2. - 1., 0., 1.) };
}

vertex Corner coatVertex(
  uint corner [[vertex_id]],
  uint index [[instance_id]],
  constant Values* values [[buffer(0)]],
  constant Coat* coats [[buffer(1)]]
) {
  constant Coat* coat = coats + index;
  vec2 size = vec2(uWide, uTall);
  vec2 at = clamp(mix(vWithin.xy, vWithin.zw, cornerOfAll(corner)), vec2(0.), size);
  vec2 place = at / size * 2. - 1.;
  return { vec4(place.x, -place.y, 0., 1.), at, index };
}

fragment vec4 coatFragment(
  Corner corner [[stage_in]],
  constant Values* values [[buffer(0)]],
  constant Coat* coats [[buffer(1)]],
  constant float& soaked [[buffer(2)]],
  texture2d<float> noise [[texture(0)]],
  texture2d<float> tile [[texture(1)]]
) {
  Laid laid = { coats + corner.coat, values, soaked, noise, tile };
  return laid.coatAt(corner.at, corner.place.xy);
}

fragment vec4 settleFragment(
  Place place [[stage_in]],
  constant Values* values [[buffer(0)]],
  constant float& soaked [[buffer(2)]],
  texture2d<float> noise [[texture(0)]],
  texture2d<float> tile [[texture(1)]],
  texture2d<float> coats [[texture(2)]]
) {
  Settled settled = { values, soaked, noise, tile };
  return settled.settledAt(coats.read(uint2(place.at.xy)).rgb, place.at.xy);
}

fragment vec4 paperFragment(
  Place place [[stage_in]],
  constant float& point [[buffer(0)]],
  texture2d<float> noise [[texture(0)]]
) {
  Paper paper = { noise };
  return vec4(paper.hillsAt(place.at.xy * point), 0., 0., 1.);
}

fragment vec4 grainFragment(
  Place place [[stage_in]],
  constant float2& told [[buffer(0)]],
  texture2d<float> noise [[texture(0)]]
) {
  Paper paper = { noise };
  return paper.grainAt(place.at.xy * told.x, told.y > 0.);
}
`;
