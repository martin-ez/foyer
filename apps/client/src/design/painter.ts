import type { PaintValue } from "@foyer/shared";
import type { Painting } from "./composition";
import {
  noiseTile,
  orderOf,
  type PaintedSize,
  type PaintOrder,
  sideOfTile,
  tile,
} from "./paint-order";
import { partsOfCoat } from "./paint-shaders";
import { watercolour } from "./tokens";
import {
  coatFragment,
  coatVertex,
  grainFragment,
  paperFragment,
  settleFragment,
  wholeVertex,
} from "./webgl-shaders";

type Program = { program: WebGLProgram; at: (name: string) => WebGLUniformLocation | null };

type Programs = Record<"coats" | "settle" | "paper" | "grain", Program>;

const floatsPerVector = 4;
const vectorsPerCoat = partsOfCoat.length;
const mostPapers = 4;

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
    const noise = noiseTile();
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
    this.check();
    this.#makeRoom(size.width, size.height);
    const order = orderOf(painting, mix, size);
    this.#lay(order, size, soaked);
    this.#settle(order, size, soaked);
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
    this.paint(painting, mix, { width, height, density });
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
    const side = sideOfTile(density);
    this.check();
    this.#makeRoom(side, side);
    const { at } = this.#start("grain", null, side, side);
    this.#use(this.#paperNoise, 0, at("uNoise"));
    gl.uniform1f(at("uPoint"), tile / side);
    gl.uniform1f(at("uIsDark"), Number(isDark));
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    return side;
  }

  #lay(
    { values, coats }: PaintOrder,
    { width, height, density }: PaintedSize,
    soaked: number,
  ): void {
    const gl = this.#gl;
    const paper = this.#paperAt(density);
    const program = this.#start("coats", this.#underCoats, width, height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.#laid);
    gl.bufferData(gl.ARRAY_BUFFER, Float32Array.from(coats), gl.DYNAMIC_DRAW);
    this.#use(this.#noise, 0, program.at("uNoise"));
    this.#use(paper, 1, program.at("uPaper"));
    this.#tell(program, values, soaked);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const count = coats.length / vectorsPerCoat / floatsPerVector;
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
    gl.disable(gl.BLEND);
  }

  #settle({ values }: PaintOrder, { width, height, density }: PaintedSize, soaked: number): void {
    const gl = this.#gl;
    const paper = this.#paperAt(density);
    const program = this.#start("settle", null, width, height);
    this.#use(this.#noise, 0, program.at("uNoise"));
    this.#use(paper, 1, program.at("uPaper"));
    this.#use(this.#coats, 2, program.at("uCoats"));
    this.#tell(program, values, soaked);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  #tell({ at }: Program, values: PaintOrder["values"], soaked: number): void {
    const gl = this.#gl;
    for (const [name, value] of Object.entries(values)) gl.uniform1f(at(name), value);
    gl.uniform1f(at("uSoaked"), soaked);
  }

  #paperAt(density: number): WebGLTexture {
    const side = sideOfTile(density);
    const texture = this.#papers.get(side) ?? this.#paper(side);
    this.#papers.delete(side);
    this.#papers.set(side, texture);
    const [oldest] = this.#papers;
    if (oldest && this.#papers.size > mostPapers) {
      this.#papers.delete(oldest[0]);
      this.#gl.deleteTexture(oldest[1]);
    }
    return texture;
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

  #noiseTexture(noise: Uint8Array, side: number): WebGLTexture {
    const gl = this.#gl;
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    const some = noise.subarray(0, side * side * 4);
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
