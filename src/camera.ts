import * as THREE from 'three';
import { wobble } from './math.ts';

export class Rig {
  readonly camera = new THREE.PerspectiveCamera(30, 1, 1, 5000);
  readonly look = new THREE.Vector3();
  yaw = 0;
  pitch = 0.6;
  span = 140;
  fov = 30;
  shake = 0;

  update(time: number, dt: number) {
    const { camera, look, yaw, pitch, span } = this;
    const distance = span / 2 / Math.tan(THREE.MathUtils.degToRad(this.fov) / 2);
    camera.position.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).multiplyScalar(distance).add(look);
    const jolt = this.shake ** 2 * span * 0.03;
    camera.position.x += wobble(time * 9, 1) * jolt;
    camera.position.y += wobble(time * 9, 2) * jolt;
    camera.up.set(Math.sin(wobble(time * 8, 3) * this.shake ** 2 * 0.03), 1, 0);
    camera.lookAt(look);
    camera.fov = this.fov;
    camera.near = Math.max(distance - 700, 1);
    camera.far = distance + 1600;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    this.shake = Math.max(this.shake - dt * 1.3, 0);
  }

  ground(x: number, y: number, height: number, out: THREE.Vector3) {
    const { camera } = this;
    out.set(x, y, 0.5).unproject(camera).sub(camera.position);
    const t = (height - camera.position.y) / Math.min(out.y, -1e-3);
    return out.multiplyScalar(t).add(camera.position);
  }
}
