import * as THREE from "three";
import { 房间配置 } from "./config.js";

export class 瞬移系统 {
  constructor({ 场景, 玩家底盘, 地面, 手柄数组, 渲染器, 相机 }) {
    this.相机 = 相机;
    this.场景 = 场景;
    this.玩家底盘 = 玩家底盘;
    this.地面 = 地面;
    this.手柄数组 = 手柄数组;
    this.渲染器 = 渲染器;
    this.射线 = new THREE.Raycaster();
    this.正在瞄准 = false;
    this.目标点 = null;
    this.当前手柄 = null;

    const 标记材质 = new THREE.MeshBasicMaterial({ color: 0xe49a53, transparent: true, opacity: .88, side: THREE.DoubleSide, depthWrite: false });
    this.标记 = new THREE.Mesh(new THREE.RingGeometry(.16, .22, 36), 标记材质);
    this.标记.rotation.x = -Math.PI / 2;
    this.标记.position.y = .018;
    this.标记.visible = false;
    场景.add(this.标记);

    const 几何 = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 0, -1)]);
    this.指示线 = new THREE.Line(几何, new THREE.LineDashedMaterial({ color: 0xe7b477, dashSize: .08, gapSize: .05, transparent: true, opacity: .8 }));
    this.指示线.computeLineDistances();
    this.指示线.visible = false;
  }

  获取左手柄() {
    return this.手柄数组.find((手柄) => 手柄.userData.输入源?.handedness === "left") || this.手柄数组[0];
  }

  获取摇杆值(手柄) {
    const 轴 = 手柄.userData.输入源?.gamepad?.axes;
    if (!轴 || !轴.length) return 0;
    return axisValue(轴);
  }

  开始瞄准(手柄) {
    this.正在瞄准 = true;
    this.当前手柄 = 手柄;
    if (!this.指示线.parent) 手柄.add(this.指示线);
    this.指示线.visible = true;
    this.标记.visible = true;
  }

  停止瞄准() {
    if (this.正在瞄准 && this.目标点) {
      const 边界 = 房间配置.移动边界;
      const 头部 = this.相机.getWorldPosition(new THREE.Vector3());
      this.玩家底盘.position.x += THREE.MathUtils.clamp(this.目标点.x, 边界.最小X, 边界.最大X) - 头部.x;
      this.玩家底盘.position.z += THREE.MathUtils.clamp(this.目标点.z, 边界.最小Z, 边界.最大Z) - 头部.z;
    }
    this.正在瞄准 = false;
    this.目标点 = null;
    this.标记.visible = false;
    this.指示线.visible = false;
  }

  更新瞄准(手柄) {
    const 原点 = 手柄.getWorldPosition(new THREE.Vector3());
    const 方向 = new THREE.Vector3(0, -.08, -1).applyQuaternion(手柄.getWorldQuaternion(new THREE.Quaternion())).normalize();
    this.射线.set(原点, 方向);
    this.射线.far = 12;
    const 命中 = this.射线.intersectObject(this.地面, false)[0];
    if (!命中) {
      this.目标点 = null;
      this.标记.visible = false;
      return;
    }
    this.目标点 = 命中.point.clone();
    this.标记.position.copy(命中.point);
    this.标记.position.y = .02;
    this.标记.visible = true;
    this.指示线.scale.z = 命中.distance;
  }

  更新() {
    if (!this.渲染器.xr.isPresenting) return;
    if (this.disabled) { this.正在瞄准=false;this.目标点=null;this.标记.visible=false;this.指示线.visible=false;return; }
    const 左手柄 = this.获取左手柄();
    const 纵轴 = this.获取摇杆值(左手柄);
    if (纵轴 < -.55 && !this.正在瞄准) this.开始瞄准(左手柄);
    if (this.正在瞄准) this.更新瞄准(this.当前手柄);
    if (纵轴 > -.25 && this.正在瞄准) this.停止瞄准();
  }
}

function axisValue(轴) {
  if (轴.length >= 4) return 轴[3];
  if (轴.length >= 2) return 轴[1];
  return 0;
}
