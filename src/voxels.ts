import * as THREE from 'three';
import { ANSI_GLSL, DITHER_GLSL, type Ansi } from './ansi.ts';
import { LIGHT_GLSL } from './light-glsl.ts';
import type { Lighting } from './lights.ts';
import type { VoxelModel } from './model.ts';

const STRIDE = 20;
const WIDTH = 1024;
const ATLAS = 2048;

export class Voxels extends THREE.Object3D {
  readonly paint = new THREE.Color(1, 1, 1);
  flash = 0;
  form = 1;
  burst = 0;
  glow = 1;
  casts = true;
  terrain = false;
  model: VoxelModel;

  constructor(model: VoxelModel) {
    super();
    this.model = model;
  }
}

export class Swarm extends THREE.Object3D {
  readonly data: Float32Array;
  count = 0;
  model: VoxelModel;

  constructor(model: VoxelModel, room: number) {
    super();
    this.model = model;
    this.data = new Float32Array(room * STRIDE);
  }

  put(i: number, m: THREE.Matrix4, r: number, g: number, b: number, glow: number) {
    const e = m.elements;
    this.data.set([e[0], e[4], e[8], e[12], e[1], e[5], e[9], e[13], e[2], e[6], e[10], e[14], r, g, b, 0, 1, 0, 0, glow], i * STRIDE);
  }
}

const PLACE_GLSL = /* glsl */ `
${ANSI_GLSL}
${LIGHT_GLSL}
uniform usampler2D uFaces;
uniform sampler2D uCrew;
uniform vec3 uOrigin, uCenter;
uniform int uBase, uCount, uSeat;
vec4 row0, row1, row2, paint, state;

struct Spot {
  vec3 world, middle, normal;
  mat3 axes;
  float size, random;
  int face;
  bool hidden;
};

Spot place(uvec2 f, int instance) {
  Spot s;
  int seat = uSeat + instance;
  ivec2 at = ivec2((seat & 255) * 5, seat >> 8);
  row0 = texelFetch(uCrew, at, 0);
  row1 = texelFetch(uCrew, at + ivec2(1, 0), 0);
  row2 = texelFetch(uCrew, at + ivec2(2, 0), 0);
  paint = texelFetch(uCrew, at + ivec2(3, 0), 0);
  state = texelFetch(uCrew, at + ivec2(4, 0), 0);
  vec3 local = vec3(f.r & 511u, (f.r >> 9) & 511u, (f.r >> 18) & 511u) + 0.5 + uOrigin;
  s.face = int(f.r >> 27);
  s.axes = transpose(mat3(row0.xyz, row1.xyz, row2.xyz));
  s.size = length(s.axes[0]);
  s.axes /= s.size;
  s.world = s.axes * local * s.size + vec3(row0.w, row1.w, row2.w);
  s.random = float(f.g >> 24) / 255.0;
  float other = fract(s.random * 57.31 + 0.13);
  if (state.y > 0.0) {
    float t = state.y;
    vec3 away = s.axes * (local - uCenter) * s.size;
    s.world += (normalize(away + 0.01) * (12.0 + 46.0 * s.random) + (vec3(s.random, other, fract(s.random * 7.3)) - vec3(0.5, 0.2, 0.5)) * 50.0) * t;
    s.world.y -= 70.0 * t * t;
    s.size *= max(1.0 - t * (0.6 + other * 0.8), 0.0);
  }
  if (state.x < 1.0) {
    float k = clamp(state.x * 1.8 - s.random * 0.8, 0.0, 1.0);
    k = 1.0 - (1.0 - k) * (1.0 - k) * (1.0 - k);
    s.world += (vec3(s.random, other, fract(s.random * 5.7 + other * 3.1)) - vec3(0.5, 0.0, 0.5)) * vec3(40.0, 70.0, 40.0) * (1.0 - k);
    s.size *= k;
  }
  s.normal = s.axes[s.face >> 1] * ((s.face & 1) == 0 ? 1.0 : -1.0);
  s.middle = s.world + s.normal * 0.5 * s.size;
  s.hidden = dot(cameraPosition - s.middle, s.normal) <= 0.0 || s.size <= 0.0;
  if (state.z > 0.5 && uCut.w > 0.0) {
    vec3 from = s.world - uCut.xyz;
    vec3 toward = normalize(cameraPosition - uCut.xyz);
    float along = dot(from, toward);
    if (from.y > 1.0 && dot(from.xz, normalize(toward.xz)) > 3.0 && length(from - toward * along) < uCut.w * (0.72 + 0.28 * s.random)) s.hidden = true;
  }
  return s;
}
`;

const litVertex = /* glsl */ `
precision highp int;
uniform int uBase, uCount, uFirst, uUsed;
uniform vec2 uRoom;
flat out int vSlot, vInstance;
void main() {
  vInstance = gl_InstanceID;
  vSlot = uBase + gl_InstanceID * uCount;
  int first = vSlot + uFirst, last = first + uUsed - 1;
  ivec2 rows = ivec2(first, last) >> 11;
  vec2 across = rows.x == rows.y ? vec2(first & ${ATLAS - 1}, (last & ${ATLAS - 1}) + 1) : vec2(0.0, ${ATLAS}.0);
  vec2 corner = vec2(gl_VertexID == 1 || gl_VertexID == 2 || gl_VertexID == 4, gl_VertexID == 2 || gl_VertexID >= 4);
  gl_Position = vec4(vec2(mix(across.x, across.y, corner.x), mix(float(rows.x), float(rows.y + 1), corner.y)) / uRoom * 2.0 - 1.0, 0.0, 1.0);
}
`;

const litFragment = /* glsl */ `
flat in int vSlot, vInstance;
${PLACE_GLSL}
uniform sampler2D uPalette;
uniform int uFirst, uUsed;
uniform mat4 projectionMatrix;
out uvec4 lit;

vec3 decode(uint a, uint b) {
  vec2 e = (vec2(float(a), float(b)) - 31.0) / 31.0;
  vec3 n = vec3(e, 1.0 - abs(e.x) - abs(e.y));
  if (n.z < 0.0) n.xy = (1.0 - abs(n.yx)) * vec2(n.x >= 0.0 ? 1.0 : -1.0, n.y >= 0.0 ? 1.0 : -1.0);
  return normalize(n);
}

void main() {
  int id = (int(gl_FragCoord.y) << 11) + int(gl_FragCoord.x) - vSlot;
  if (id < uFirst || id >= uFirst + uUsed) discard;
  uvec2 f = texelFetch(uFaces, ivec2(id & ${WIDTH - 1}, id >> 10), 0).rg;
  Spot s = place(f, vInstance);
  if (s.hidden) discard;
  vec4 eye = projectionMatrix * viewMatrix * vec4(s.middle, 1.0);
  if (any(greaterThan(abs(eye.xy), vec2(eye.w * 1.05 + 2.0)))) discard;
  vec4 ink = texelFetch(uPalette, ivec2(int(f.g & 255u), 0), 0);
  float ao = float((f.g >> 8) & 15u) / 15.0;
  bool terrain = state.z > 0.5;
  vec3 shaded = normalize(s.axes * decode((f.g >> 12) & 63u, (f.g >> 18) & 63u) * 0.62 + s.normal * 0.5);
  vec3 albedo = pow(ink.rgb, vec3(2.2)) * paint.rgb * (0.86 + 0.28 * s.random);
  float glow = ink.a * state.w;
  if (glow > 0.0 && terrain) glow *= 0.62 + 0.5 * sin(s.world.x * 0.11 + uTime * 0.9 + sin(s.world.z * 0.13 - uTime * 0.7) * 2.0) * sin(s.world.z * 0.09 + uTime * 0.5);
  glow = max(glow, 0.0);
  float fog = fogAt(s.world);
  vec3 color = uHaze;
  if (fog > 0.0) color = mix(uHaze, albedo * illuminate(s.middle, s.normal, shaded, ao, terrain, s.random), fog);
  color += albedo * glow * 1.4;
  color = mix(color, vec3(1.0, 0.92, 0.8), clamp(paint.w, 0.0, 1.0));
  lit = uvec4(quantize(color), uint(min(glow * 100.0, 255.0)));
}
`;

const vertex = /* glsl */ `
${PLACE_GLSL}
uniform usampler2D uLit;
flat out uvec3 vCell;
flat out float vGlow;
out vec2 vUv;

void main() {
  int id = gl_VertexID >> 2, corner = gl_VertexID & 3;
  Spot s = place(texelFetch(uFaces, ivec2(id & ${WIDTH - 1}, id >> 10), 0).rg, gl_InstanceID);
  vUv = vec2(corner == 1 || corner == 2, corner >= 2);
  vCell = uvec3(0u);
  vGlow = 0.0;
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  if (s.hidden) return;
  int slot = uBase + gl_InstanceID * uCount + id;
  uvec4 lit = texelFetch(uLit, ivec2(slot & ${ATLAS - 1}, slot >> 11), 0);
  vCell = lit.rgb;
  vGlow = float(lit.a) / 100.0;
  int axis = s.face >> 1;
  vec3 right = s.axes[axis == 0 ? 2 : 0], up = s.axes[axis == 1 ? 2 : 1];
  gl_Position = projectionMatrix * viewMatrix * vec4(s.middle + (right * (vUv.x - 0.5) + up * (vUv.y - 0.5)) * s.size, 1.0);
}
`;

const fragment = /* glsl */ `
${ANSI_GLSL}
${DITHER_GLSL}
flat in uvec3 vCell;
flat in float vGlow;
in vec2 vUv;
out vec4 fragColor;
void main() {
  fragColor = vec4(cellColor(vCell, vUv) * (1.0 + vGlow * 0.5), 1.0);
}
`;

const indices = new Map<number, THREE.BufferAttribute>();

function indexFor(faces: number) {
  const room = 2 ** Math.ceil(Math.log2(Math.max(faces, 256)));
  const known = indices.get(room);
  if (known) return known;
  const list = new Uint32Array(room * 6);
  for (let i = 0; i < room; i++) list.set([1, 2, 0, 2, 3, 0].map((v) => v + i * 4), i * 6);
  const index = new THREE.BufferAttribute(list, 1);
  indices.set(room, index);
  return index;
}

class Batch {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  readonly lit: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  count = 0;
  idle = 0;
  data = new Float32Array(STRIDE);
  private version = -1;
  private readonly model: VoxelModel;

  constructor(model: VoxelModel, shared: Record<string, THREE.IUniform>) {
    this.model = model;
    const palette = new THREE.DataTexture(model.grid.palette, 256, 1);
    palette.needsUpdate = true;
    const uniforms = { ...shared, uFaces: { value: null }, uPalette: { value: palette }, uOrigin: { value: model.origin }, uCenter: { value: model.center }, uBase: { value: 0 }, uCount: { value: 0 }, uFirst: { value: 0 }, uUsed: { value: 0 }, uSeat: { value: 0 } };
    this.mesh = new THREE.Mesh(new THREE.InstancedBufferGeometry(), new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: vertex, fragmentShader: fragment, side: THREE.DoubleSide, uniforms }));
    this.lit = new THREE.Mesh(new THREE.InstancedBufferGeometry(), new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: litVertex, fragmentShader: litFragment, depthTest: false, depthWrite: false, side: THREE.DoubleSide, uniforms }));
    this.lit.geometry.setDrawRange(0, 6);
    for (const node of [this.mesh, this.lit]) node.frustumCulled = node.matrixAutoUpdate = false;
  }

  private room(extra: number) {
    const need = (this.count + extra) * STRIDE;
    if (need <= this.data.length) return;
    const old = this.data;
    this.data = new Float32Array(Math.max(old.length * 2, need));
    this.data.set(old);
  }

  push({ matrixWorld: { elements: e }, paint, flash, form, burst, terrain, glow }: Voxels) {
    this.room(1);
    const { data } = this;
    const i = this.count++ * STRIDE;
    data[i] = e[0]; data[i + 1] = e[4]; data[i + 2] = e[8]; data[i + 3] = e[12];
    data[i + 4] = e[1]; data[i + 5] = e[5]; data[i + 6] = e[9]; data[i + 7] = e[13];
    data[i + 8] = e[2]; data[i + 9] = e[6]; data[i + 10] = e[10]; data[i + 11] = e[14];
    data[i + 12] = paint.r; data[i + 13] = paint.g; data[i + 14] = paint.b; data[i + 15] = flash;
    data[i + 16] = form; data[i + 17] = burst; data[i + 18] = terrain ? 1 : 0; data[i + 19] = glow;
  }

  pour(swarm: Swarm) {
    this.room(swarm.count);
    this.data.set(swarm.data.subarray(0, swarm.count * STRIDE), this.count * STRIDE);
    this.count += swarm.count;
  }

  flush(base: number, seat: number, eye: THREE.Vector3) {
    const { mesh, model, lit } = this;
    const { geometry, material } = mesh;
    const faces = model.faces.length / 2;
    mesh.visible = lit.visible = this.count > 0 && faces > 0;
    this.idle = this.count ? 0 : this.idle + 1;
    if (!mesh.visible) return 0;
    if (this.version !== model.version) {
      this.version = model.version;
      (material.uniforms.uFaces.value as THREE.Texture | null)?.dispose();
      const height = Math.ceil(faces / WIDTH);
      const data = new Uint32Array(WIDTH * height * 2);
      data.set(model.faces);
      const texture = new THREE.DataTexture(data, WIDTH, height, THREE.RGIntegerFormat, THREE.UnsignedIntType);
      texture.internalFormat = 'RG32UI';
      texture.needsUpdate = true;
      material.uniforms.uFaces.value = texture;
      geometry.setIndex(indexFor(faces));
    }
    const [start, end] = this.facing(eye);
    geometry.setDrawRange(start * 6, (end - start) * 6);
    material.uniforms.uFirst.value = start;
    material.uniforms.uUsed.value = end - start;
    if (start === end) mesh.visible = lit.visible = false;
    material.uniforms.uBase.value = base;
    material.uniforms.uSeat.value = seat;
    material.uniforms.uCount.value = faces;
    geometry.instanceCount = lit.geometry.instanceCount = this.count;
    return faces * this.count;
  }

  private facing(eye: THREE.Vector3): [number, number] {
    const { model: { groups, from, to }, data } = this;
    if (data[18] !== 1) return [0, groups[6]];
    const seen = [eye.x < to[0], eye.y > from[1], eye.z > from[2], eye.x > from[0], eye.y < to[1], eye.z < to[2]];
    const first = seen.indexOf(true);
    return first < 0 ? [0, 0] : [groups[first], groups[seen.lastIndexOf(true) + 1]];
  }

  dispose() {
    const { geometry, material } = this.mesh;
    this.mesh.removeFromParent();
    this.lit.removeFromParent();
    this.lit.geometry.dispose();
    this.lit.material.dispose();
    geometry.index = null;
    geometry.dispose();
    material.uniforms.uFaces.value?.dispose();
    material.uniforms.uPalette.value.dispose();
    material.dispose();
  }
}

export class VoxelRenderer {
  readonly root = new THREE.Group();
  faces = 0;
  private readonly lit = new THREE.Scene();
  private readonly atlas = new THREE.WebGLRenderTarget(ATLAS, 256, { format: THREE.RGBAIntegerFormat, type: THREE.UnsignedByteType, internalFormat: 'RGBA8UI', depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  private readonly room = new THREE.Vector2(ATLAS, 256);
  private readonly crew = { value: this.seats(1024) };
  private readonly batches = new Map<VoxelModel, Batch>();
  private readonly frustum = new THREE.Frustum();
  private readonly matrix = new THREE.Matrix4();
  private readonly sphere = new THREE.Sphere();
  private readonly shared: Record<string, THREE.IUniform>;

  constructor(ansi: Ansi, lighting: Lighting) {
    this.shared = { ...ansi.uniforms, ...lighting.uniforms, uLit: { value: this.atlas.texture }, uRoom: { value: this.room }, uCrew: this.crew };
  }

  private seats(room: number) {
    const t = new THREE.DataTexture(new Float32Array(room * STRIDE), 256 * 5, room / 256, THREE.RGBAFormat, THREE.FloatType);
    t.needsUpdate = true;
    return t;
  }

  private batch(model: VoxelModel) {
    let batch = this.batches.get(model);
    if (!batch) {
      batch = new Batch(model, this.shared);
      this.batches.set(model, batch);
      this.root.add(batch.mesh);
      this.lit.add(batch.lit);
    }
    return batch;
  }

  private visit(node: THREE.Object3D) {
    if (!node.visible || node === this.root) return;
    if (node instanceof Voxels) {
      this.sphere.center.copy(node.model.center).applyMatrix4(node.matrixWorld);
      this.sphere.radius = node.model.radius * node.matrixWorld.getMaxScaleOnAxis() + (node.burst || node.form < 1 ? 80 : 0);
      if (this.frustum.intersectsSphere(this.sphere)) this.batch(node.model).push(node);
    } else if (node instanceof Swarm) this.batch(node.model).pour(node);
    for (const child of node.children) this.visit(child);
  }

  collect(renderer: THREE.WebGLRenderer, scene: THREE.Object3D, camera: THREE.Camera) {
    this.frustum.setFromProjectionMatrix(this.matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    for (const batch of this.batches.values()) batch.count = 0;
    this.visit(scene);
    this.faces = 0;
    let seat = 0;
    for (const batch of this.batches.values()) seat += batch.count;
    if (seat * STRIDE > this.crew.value.image.data!.length) {
      this.crew.value.dispose();
      this.crew.value = this.seats(2 ** Math.ceil(Math.log2(seat)));
    }
    const data = this.crew.value.image.data as Float32Array;
    seat = 0;
    for (const [model, batch] of this.batches) {
      data.set(batch.data.subarray(0, batch.count * STRIDE), seat * STRIDE);
      this.faces += batch.flush(this.faces, seat, camera.position);
      seat += batch.count;
      if (batch.idle < 900) continue;
      batch.dispose();
      this.batches.delete(model);
    }
    const rows = 2 ** Math.ceil(Math.log2(Math.max(this.faces / ATLAS, 256)));
    if (rows > this.room.y) {
      this.room.y = rows;
      this.atlas.setSize(ATLAS, rows);
    }
    this.crew.value.needsUpdate = true;
    renderer.setRenderTarget(this.atlas);
    renderer.render(this.lit, camera);
  }
}
