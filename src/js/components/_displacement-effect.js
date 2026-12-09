const VERTEX = `
  attribute vec2 position;
  varying vec2 vUv;

  void main() {
    vUv = position * 0.5 + 0.5;
    gl_Position = vec4(position, 0.0, 1.0);
  }
`;

const FRAGMENT = `
  precision mediump float;

  varying vec2 vUv;
  uniform float dispFactor;
  uniform float intensity;
  uniform float angle1;
  uniform float angle2;
  uniform vec2 scale1;
  uniform vec2 scale2;
  uniform sampler2D disp;
  uniform sampler2D texture1;
  uniform sampler2D texture2;

  mat2 getRotM(float angle) {
    float s = sin(angle);
    float c = cos(angle);
    return mat2(c, -s, s, c);
  }

  vec2 cover(vec2 uv, vec2 scale) {
    return (uv - 0.5) * scale + 0.5;
  }

  void main() {
    vec4 dispMap = texture2D(disp, vUv);
    vec2 dispVec = vec2(dispMap.r, dispMap.g);
    vec2 uv1 = cover(vUv, scale1) + getRotM(angle1) * dispVec * intensity * dispFactor;
    vec2 uv2 = cover(vUv, scale2) + getRotM(angle2) * dispVec * intensity * (1.0 - dispFactor);
    gl_FragColor = mix(texture2D(texture1, uv1), texture2D(texture2, uv2), dispFactor);
  }
`;

const easeOutExpo = (t) => (t >= 1 ? 1 : 1 - 2 ** (-10 * t));

const loadImage = (img) =>
  new Promise((resolve, reject) => {
    const image = new Image();
    image.crossOrigin = 'anonymous';
    image.onload = () => resolve(image);
    image.onerror = reject;
    if (img.srcset) {
      image.sizes = img.sizes;
      image.srcset = img.srcset;
    }
    image.src = img.currentSrc || img.src;
  });

const createNoiseMap = (size = 256, cells = 16) => {
  const small = document.createElement('canvas');
  small.width = small.height = cells;
  const ctx = small.getContext('2d');
  const pixels = ctx.createImageData(cells, cells);
  for (let i = 0; i < pixels.data.length; i += 4) {
    pixels.data[i] = Math.random() * 255;
    pixels.data[i + 1] = Math.random() * 255;
    pixels.data[i + 2] = 0;
    pixels.data[i + 3] = 255;
  }
  ctx.putImageData(pixels, 0, 0);

  const map = document.createElement('canvas');
  map.width = map.height = size;
  const mapCtx = map.getContext('2d');
  mapCtx.imageSmoothingEnabled = true;
  mapCtx.imageSmoothingQuality = 'high';
  mapCtx.drawImage(small, 0, 0, size, size);
  return map;
};

export default class DisplacementEffect {
  static defaults = {
    intensity: 0.1,
    angle1: Math.PI / 4,
    angle2: (Math.PI / 4) * 3,
    duration: 1600,
    displacementSrc: '',
    maxPixelRatio: 2,
  };

  constructor(canvas, options = {}) {
    this.canvas = canvas;
    this.options = { ...DisplacementEffect.defaults, ...options };
    this.textures = [];
    this.current = 0;
    this.frame = null;
    this.drag = null;
  }

  async init(images, startIndex = 0) {
    const gl = this.canvas.getContext('webgl', { antialias: false, premultipliedAlpha: false });
    if (!gl) return false;
    this.gl = gl;

    try {
      const [slides, dispSource] = await Promise.all([
        Promise.all(images.map(loadImage)),
        this.options.displacementSrc
          ? loadImage({ src: this.options.displacementSrc })
          : Promise.resolve(createNoiseMap()),
      ]);
      if (!this.gl) return false;

      this.program = this.createProgram();
      this.dispTexture = this.createTexture(dispSource);
      this.textures = slides.map((image) => ({
        texture: this.createTexture(image),
        aspect: image.naturalWidth / image.naturalHeight,
      }));
    } catch (error) {
      return false;
    }

    this.current = startIndex;
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(this.canvas);
    this.resize();
    return true;
  }

  createShader(type, source) {
    const { gl } = this;
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
    return shader;
  }

  createProgram() {
    const { gl } = this;
    const program = gl.createProgram();
    gl.attachShader(program, this.createShader(gl.VERTEX_SHADER, VERTEX));
    gl.attachShader(program, this.createShader(gl.FRAGMENT_SHADER, FRAGMENT));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const position = gl.getAttribLocation(program, 'position');
    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);

    this.uniforms = Object.fromEntries(
      ['dispFactor', 'intensity', 'angle1', 'angle2', 'scale1', 'scale2', 'disp', 'texture1', 'texture2'].map(
        (name) => [name, gl.getUniformLocation(program, name)]
      )
    );
    gl.uniform1f(this.uniforms.intensity, this.options.intensity);
    gl.uniform1f(this.uniforms.angle1, this.options.angle1);
    gl.uniform1f(this.uniforms.angle2, this.options.angle2);
    gl.uniform1i(this.uniforms.disp, 0);
    gl.uniform1i(this.uniforms.texture1, 1);
    gl.uniform1i(this.uniforms.texture2, 2);
    return program;
  }

  createTexture(source) {
    const { gl } = this;
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    return texture;
  }

  coverScale(imageAspect) {
    const canvasAspect = this.canvas.width / this.canvas.height || 1;
    return imageAspect > canvasAspect ? [canvasAspect / imageAspect, 1] : [1, imageAspect / canvasAspect];
  }

  resize() {
    if (!this.gl) return;
    const ratio = Math.min(window.devicePixelRatio || 1, this.options.maxPixelRatio);
    const width = Math.round(this.canvas.clientWidth * ratio);
    const height = Math.round(this.canvas.clientHeight * ratio);
    if (!width || !height) return;
    this.canvas.width = width;
    this.canvas.height = height;
    this.gl.viewport(0, 0, width, height);
    if (!this.frame) this.render(this.current, this.current, 0);
  }

  render(from, to, progress) {
    const { gl, uniforms } = this;
    const a = this.textures[from];
    const b = this.textures[to];
    if (!gl || !a || !b) return;

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.dispTexture);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, a.texture);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, b.texture);

    gl.uniform2fv(uniforms.scale1, this.coverScale(a.aspect));
    gl.uniform2fv(uniforms.scale2, this.coverScale(b.aspect));
    gl.uniform1f(uniforms.dispFactor, progress);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  animate(target, from, to, onComplete) {
    cancelAnimationFrame(this.frame);
    const base = this.current;
    const start = performance.now();
    const duration = this.options.duration * Math.max(Math.abs(to - from), 0.25);

    const tick = (now) => {
      const t = Math.min((now - start) / duration, 1);
      this.render(base, target, from + (to - from) * easeOutExpo(t));
      if (t < 1) {
        this.frame = requestAnimationFrame(tick);
      } else {
        this.frame = null;
        onComplete?.();
      }
    };
    this.frame = requestAnimationFrame(tick);
  }

  transitionTo(index) {
    if (!this.gl || index === this.current || !this.textures[index]) return;
    const from = this.drag?.target === index ? this.drag.progress : 0;
    this.drag = null;

    this.animate(index, from, 1, () => {
      this.current = index;
      this.render(index, index, 0);
    });
  }

  dragTo(target, progress) {
    if (!this.gl || target === this.current || !this.textures[target]) return;
    cancelAnimationFrame(this.frame);
    this.frame = null;
    this.drag = { target, progress };
    this.render(this.current, target, progress);
  }

  cancelDrag() {
    if (!this.gl || !this.drag) return;
    const { target, progress } = this.drag;
    this.drag = null;
    this.animate(target, progress, 0);
  }

  jumpTo(index) {
    if (!this.gl || !this.textures[index]) return;
    cancelAnimationFrame(this.frame);
    this.frame = null;
    this.drag = null;
    this.current = index;
    this.render(index, index, 0);
  }

  destroy() {
    cancelAnimationFrame(this.frame);
    this.resizeObserver?.disconnect();
    this.gl?.getExtension('WEBGL_lose_context')?.loseContext();
    this.gl = null;
    this.textures = [];
  }
}
