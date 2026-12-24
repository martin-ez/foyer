import type { PaintValue } from "@foyer/shared/documents";
import { type Coat, type Composition, compose, type Painting } from "./composition";
import {
  coatFragment,
  coatVertex,
  grainFragment,
  paperFragment,
  settleFragment,
  wholeVertex,
} from "./paint-shaders";
import { randomFrom } from "./random";
import { watercolour } from "./tokens";

/** How large a painting is: its size in the screen's pixels, how many of them one of its points
 *  takes, and how many one of the page's does. */
export type PaintedSize = { width: number; height: number; scale: number; density: number };

type Program = { program: WebGLProgram; at: (name: string) => WebGLUniformLocation | null };

type Programs = Record<"coats" | "settle" | "paper" | "grain", Program>;

const unit = watercolour.band.height;
const tile = 256;
const floatsPerVector = 4;
const vectorsPerCoat = 7;
const mostPapers = 4;
const kinds = { hill: 0, oval: 1, ribbon: 2, stroke: 3 };

/** Paints watercolours on the GPU, one at a time, on a canvas of its own that they're then copied
 *  from. It only makes that canvas smaller when asked, since a new size costs more than most
 *  paintings. */
export class Painter {
  readonly canvas = document.createElement("canvas");
  readonly #gl: WebGL2RenderingContext;
  readonly #programs: Programs;
  readonly #compiles: { COMPLETION_STATUS_KHR: number } | null;
  readonly #noise: WebGLTexture;
  readonly #paperNoise: WebGLTexture;
  readonly #coats: WebGLTexture;
  readonly #underCoats: WebGLFramebuffer;
  readonly #corners: WebGLVertexArrayObject;
  readonly #laid: WebGLBuffer;
  readonly #papers = new Map<number, WebGLTexture>();
  #isChecked = false;
  #hasRoom = false;

  /** Starts getting ready, or throws where the browser can't use the GPU. */
  constructor() {
    const gl = this.canvas.getContext("webgl2", {
      alpha: true,
      antialias: false,
      depth: false,
      stencil: false,
    });
    if (!gl?.getExtension("EXT_color_buffer_float") && !gl?.getExtension(halfFloats)) {
      throw new Error("This browser can't paint on the GPU.");
    }
    this.#gl = gl;
    this.#compiles = gl.getExtension("KHR_parallel_shader_compile");
    this.#programs = {
      coats: this.#program(coatVertex, coatFragment),
      settle: this.#program(wholeVertex, settleFragment),
      paper: this.#program(wholeVertex, paperFragment),
      grain: this.#program(wholeVertex, grainFragment),
    };
    const random = randomFrom("noise");
    const noise = Uint32Array.from({ length: tile * tile }, () => random() * 2 ** 32);
    this.#noise = this.#noiseTexture(noise, tile);
    this.#paperNoise = this.#noiseTexture(noise, tile / 4);
    this.#coats = gl.createTexture();
    this.#underCoats = gl.createFramebuffer();
    this.#laid = gl.createBuffer();
    this.#corners = this.#cornersOfCoats();
  }

  /** Whether it can paint without holding up the page while the browser prepares its shaders. */
  get isReady(): boolean {
    const compiles = this.#compiles;
    if (this.#isChecked || !compiles) return true;
    return Object.values(this.#programs).every(({ program }) =>
      this.#gl.getProgramParameter(program, compiles.COMPLETION_STATUS_KHR),
    );
  }

  /** Whether the browser took the GPU back, after which it paints nothing. */
  get isLost(): boolean {
    return this.#gl.isContextLost();
  }

  /** Makes sure its shaders work, or throws with what's wrong with them. */
  check(): void {
    if (this.#isChecked) return;
    const gl = this.#gl;
    for (const { program } of Object.values(this.#programs)) {
      if (gl.getProgramParameter(program, gl.LINK_STATUS) || gl.isContextLost()) continue;
      const [vertex, fragment] = gl.getAttachedShaders(program) ?? [];
      const says = [vertex, fragment].map((shader) => shader && gl.getShaderInfoLog(shader));
      throw new Error(`A shader of the paint doesn't work: ${says.join(" ")}`);
    }
    this.#isChecked = true;
  }

  /** Makes its canvas about as small as a painting that will be on it. Without a GPU, copying even a
   *  small painting takes as long as the whole canvas is large. */
  shrinkTo(width: number, height: number): void {
    const { canvas } = this;
    if (canvas.width * canvas.height > 2 * width * height) this.#resize(width, height);
  }

  /** Paints on the canvas, from its bottom left corner. Paint that hasn't all `soaked` in yet, from
   *  0 to 1, is still wet and on its way to its edges. */
  paint(painting: Painting, mix: PaintValue, size: PaintedSize, soaked = 1): void {
    const { width, height, scale } = size;
    this.check();
    this.#makeRoom(width, height);
    const composition = compose(painting, mix, width / scale / unit);
    this.#lay(composition, painting, mix, size, soaked);
    this.#settle(painting, mix, size, soaked);
  }

  /** The pixels of one row of a place's painting, `share` of the way down it and as wide as a
   *  phone, with their colours multiplied by their alpha. They come once the GPU has painted them,
   *  while the page goes on. */
  async rowOf(
    painting: Painting,
    mix: PaintValue,
    share: number,
    density: number,
  ): Promise<Uint8Array> {
    const gl = this.#gl;
    const { width, height } = watercolour.band;
    const row = Math.min(height - 1, Math.floor(share * height));
    this.check();
    this.#makeRoom(width, height);
    this.#paperAt(density);
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(0, height - 1 - row, width, 1);
    this.paint(painting, mix, { width, height, scale: 1, density });
    gl.disable(gl.SCISSOR_TEST);
    const pixels = new Uint8Array(width * 4);
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buffer);
    gl.bufferData(gl.PIXEL_PACK_BUFFER, pixels.length, gl.STREAM_READ);
    gl.readPixels(0, height - 1 - row, width, 1, gl.RGBA, gl.UNSIGNED_BYTE, 0);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    await this.drawn();
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buffer);
    gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, pixels);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    gl.deleteBuffer(buffer);
    return pixels;
  }

  /** Waits until the GPU has painted everything so far, and gives how many milliseconds that took
   *  it from now, or 0 if it was done by the time the page looked. */
  drawn(): Promise<number> {
    const gl = this.#gl;
    const since = performance.now();
    const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    return new Promise((resolve) => {
      const look = (isFirst: boolean) => {
        const status = fence ? gl.clientWaitSync(fence, 0, 0) : gl.WAIT_FAILED;
        if (status === gl.TIMEOUT_EXPIRED) {
          setTimeout(look, 4, false);
          return;
        }
        gl.deleteSync(fence);
        resolve(isFirst ? 0 : performance.now() - since);
      };
      setTimeout(look, 0, true);
    });
  }

  /** Draws the grain of the paper on the canvas, from its bottom left corner: a tile 256 points each
   *  way that repeats, with `density` pixels for each point. Gives how many pixels wide it is. */
  drawGrain(isDark: boolean, density: number): number {
    const gl = this.#gl;
    const side = Math.round(tile * density);
    this.check();
    this.#makeRoom(side, side);
    const { at } = this.#start("grain", null, side, side);
    this.#use(this.#paperNoise, 0, at("uNoise"));
    gl.uniform1f(at("uPoint"), tile / side);
    gl.uniform1i(at("uIsDark"), Number(isDark));
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    return side;
  }

  #lay(
    { coats, reach, rough }: Composition,
    { dab }: Painting,
    mix: PaintValue,
    { width, height, scale, density }: PaintedSize,
    soaked: number,
  ): void {
    const gl = this.#gl;
    const paper = this.#paperAt(density);
    const { at } = this.#start("coats", this.#underCoats, width, height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.#laid);
    gl.bufferData(gl.ARRAY_BUFFER, Float32Array.from(coats.flatMap(numbersOf)), gl.DYNAMIC_DRAW);
    this.#use(this.#noise, 0, at("uNoise"));
    this.#use(paper.texture, 1, at("uPaper"));
    gl.uniform1i(at("uPaperSide"), paper.side);
    gl.uniform2f(at("uSize"), width / scale / unit, height / scale / unit);
    gl.uniform1f(at("uPixel"), 1 / (unit * scale));
    gl.uniform1f(at("uRows"), height);
    gl.uniform1f(at("uWet"), mix.edges);
    gl.uniform1f(at("uRims"), 2 * mix.rims);
    gl.uniform1f(at("uRough"), rough);
    gl.uniform1f(at("uReach"), reach);
    gl.uniform1f(at("uSoaked"), soaked);
    gl.uniform1i(at("uIsDab"), Number(dab !== undefined));
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, coats.length);
    gl.disable(gl.BLEND);
  }

  #settle(
    { dab, dark }: Painting,
    mix: PaintValue,
    { width, height, density }: PaintedSize,
    soaked: number,
  ): void {
    const gl = this.#gl;
    const paper = this.#paperAt(density);
    const { at } = this.#start("settle", null, width, height);
    this.#use(this.#noise, 0, at("uNoise"));
    this.#use(paper.texture, 1, at("uPaper"));
    this.#use(this.#coats, 2, at("uCoats"));
    gl.uniform1i(at("uPaperSide"), paper.side);
    gl.uniform2f(at("uPixels"), width, height);
    gl.uniform1f(at("uPoint"), 1 / density);
    gl.uniform1f(at("uStrength"), (0.22 + 0.9 * mix.strength) * (dab?.boost ?? 1));
    gl.uniform1f(at("uGrain"), 1.5 * mix.grain * (dark ? 0.45 : 1) * (0.4 + 0.6 * soaked));
    gl.uniform1i(at("uIsDab"), Number(dab !== undefined));
    gl.uniform1i(at("uIsDark"), Number(dark));
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  #paperAt(density: number): { texture: WebGLTexture; side: number } {
    const side = Math.round(tile * density);
    const texture = this.#papers.get(side) ?? this.#paper(side);
    this.#papers.delete(side);
    this.#papers.set(side, texture);
    const [oldest] = this.#papers;
    if (oldest && this.#papers.size > mostPapers) {
      this.#papers.delete(oldest[0]);
      this.#gl.deleteTexture(oldest[1]);
    }
    return { texture, side };
  }

  #paper(side: number): WebGLTexture {
    const gl = this.#gl;
    const texture = this.#emptyTexture(gl.R8, side, side);
    const frame = this.#frameOn(gl.createFramebuffer(), texture);
    const { at } = this.#start("paper", frame, side, side);
    this.#use(this.#paperNoise, 0, at("uNoise"));
    gl.uniform1f(at("uPoint"), tile / side);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.deleteFramebuffer(frame);
    return texture;
  }

  #makeRoom(width: number, height: number): void {
    const { canvas } = this;
    if (this.#hasRoom && width <= canvas.width && height <= canvas.height) return;
    this.#resize(Math.max(width, canvas.width), Math.max(height, canvas.height));
  }

  #resize(width: number, height: number): void {
    const { canvas } = this;
    canvas.width = width;
    canvas.height = height;
    const gl = this.#gl;
    gl.bindTexture(gl.TEXTURE_2D, this.#coats);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA16F,
      canvas.width,
      canvas.height,
      0,
      gl.RGBA,
      gl.HALF_FLOAT,
      null,
    );
    this.#showEachPixel();
    this.#frameOn(this.#underCoats, this.#coats);
    this.#hasRoom = true;
  }

  #start(
    name: keyof Programs,
    frame: WebGLFramebuffer | null,
    width: number,
    height: number,
  ): Program {
    const gl = this.#gl;
    const used = this.#programs[name];
    // biome-ignore lint/correctness/useHookAtTopLevel: `useProgram` is WebGL's, not a hook.
    gl.useProgram(used.program);
    gl.bindVertexArray(this.#corners);
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
    gl.viewport(0, 0, width, height);
    return used;
  }

  #program(vertex: string, fragment: string): Program {
    const gl = this.#gl;
    const program = gl.createProgram();
    for (const [type, source] of [
      [gl.VERTEX_SHADER, vertex],
      [gl.FRAGMENT_SHADER, fragment],
    ] as const) {
      const shader = gl.createShader(type);
      if (!shader) throw new Error("The browser took the GPU back.");
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    const places = new Map<string, WebGLUniformLocation | null>();
    const at = (name: string) => {
      const known = places.get(name) ?? gl.getUniformLocation(program, name);
      places.set(name, known);
      return known;
    };
    return { program, at };
  }

  #cornersOfCoats(): WebGLVertexArrayObject {
    const gl = this.#gl;
    const corners = gl.createVertexArray();
    gl.bindVertexArray(corners);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, Float32Array.of(0, 0, 1, 0, 0, 1, 1, 1), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.#laid);
    const vector = floatsPerVector * Float32Array.BYTES_PER_ELEMENT;
    for (let index = 0; index < vectorsPerCoat; index++) {
      const place = index + 1;
      gl.enableVertexAttribArray(place);
      gl.vertexAttribPointer(
        place,
        floatsPerVector,
        gl.FLOAT,
        false,
        vectorsPerCoat * vector,
        index * vector,
      );
      gl.vertexAttribDivisor(place, 1);
    }
    return corners;
  }

  #noiseTexture(noise: Uint32Array, side: number): WebGLTexture {
    const gl = this.#gl;
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    const some = new Uint8Array(noise.buffer, 0, side * side * 4);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, side, side, 0, gl.RGBA, gl.UNSIGNED_BYTE, some);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    return texture;
  }

  #emptyTexture(format: number, width: number, height: number): WebGLTexture {
    const gl = this.#gl;
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texStorage2D(gl.TEXTURE_2D, 1, format, width, height);
    this.#showEachPixel();
    return texture;
  }

  #showEachPixel(): void {
    const gl = this.#gl;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  }

  #frameOn(frame: WebGLFramebuffer, texture: WebGLTexture): WebGLFramebuffer {
    const gl = this.#gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    return frame;
  }

  #use(texture: WebGLTexture, unitOfGpu: number, place: WebGLUniformLocation | null): void {
    const gl = this.#gl;
    gl.activeTexture(gl.TEXTURE0 + unitOfGpu);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.uniform1i(place, unitOfGpu);
  }
}

const halfFloats = "EXT_color_buffer_half_float";

function numbersOf({ shape, pigments: [one, other], ...coat }: Coat): number[] {
  const { strength, edge, size, lifts, soft, wetter, offset, within } = coat;
  const kind = [kinds[shape.kind], strength, edge, lifts ? -size : size];
  return [
    ...kind,
    ...numbersOfShape(shape),
    ...one,
    soft,
    ...other,
    wetter,
    ...offset,
    0,
    0,
    ...within,
  ];
}

function numbersOfShape(shape: Coat["shape"]): number[] {
  switch (shape.kind) {
    case "hill":
      return [shape.bottom, shape.lean, shape.tall, shape.often, shape.phase, 0, 0, 0];
    case "oval":
      return [shape.x, shape.y, shape.wide, shape.tall, shape.deep, shape.lean, 0, 0];
    case "ribbon":
      return [shape.down, shape.tall, shape.often, shape.phase, shape.thick, 0, 0, 0];
    case "stroke":
      return [shape.x, shape.half, shape.lean, shape.bottom, 0, 0, 0, 0];
  }
}
