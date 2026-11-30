import * as THREE from "three";
import { 吸附距离 } from "./config.js?v=wall-records";
import { 磁带曲目, 工作室音频, 放映节目 } from "./media.js?v=wall-records";
import { XRCore } from "./xr-core.js";

const 获取设备根 = (对象) => {
  let 当前 = 对象;
  while (当前 && !当前.userData.是否设备标记) 当前 = 当前.parent;
  return 当前 || null;
};

export class 交互系统 {
  constructor({ 场景, 相机, 渲染器, 设备数组, 幕布, 灯光, 手柄数组 }) {
    this.场景 = 场景;
    this.相机 = 相机;
    this.渲染器 = 渲染器;
    this.设备数组 = 设备数组;
    this.幕布 = 幕布;
    this.灯光 = 灯光;
    this.手柄数组 = 手柄数组;
    this.射线 = new THREE.Raycaster();
    this.鼠标 = new THREE.Vector2();
    this.桌面携带锚点 = new THREE.Object3D();
    this.桌面携带锚点.position.set(0, -.12, -1.15);
    this.相机.add(this.桌面携带锚点);
    this.桌面持有物 = null;
    this.已装入唱片 = null;
    this.手柄持有物 = new Map();
    this.状态 = { 唱片已放置: false, 磁带已放置: false, 胶片已放置: false, 台灯开启: true, 专属音频: false, 左墙灯开启: true, 右墙灯开启: true };
    this.放映 = new 放映节目((是视频) => {
      if (是视频) this.音频.播放(this.放映.视频);
      this.更新状态界面();
    });
    this.音频 = new 工作室音频(this.放映.视频, () => this.更新状态界面(), (文字) => this.显示提示(文字));
    this.听众位置 = new THREE.Vector3();
    this.声源位置 = new THREE.Vector3();
    this.声源 = { vinyl: this.找设备("黑胶唱片机"), tape: this.找设备("磁带录音机"), film: this.找设备("胶片投影仪") };
    this.胶片盒 = this.找设备("胶片盒");
    this.在观影区 = false;
    this.手动移开 = false;
    this.提示计时器 = null;
    this.绑定界面();
    this.绑定手柄();
    this.更新状态界面();
    this.音频.准备背景();
  }

  找设备(标识) { return this.设备数组.find((对象) => 对象.userData.标识 === 标识); }

  绑定界面() {
    this.信息面板 = document.querySelector("#info-panel");
    this.信息标题 = document.querySelector("#info-title");
    this.信息说明 = document.querySelector("#info-description");
    this.信息动作 = document.querySelector("#info-action");
    this.信息眉题 = document.querySelector("#info-kicker");
    this.提示框 = document.querySelector("#toast");
    this.唱片操作 = document.querySelector("#record-actions");
    document.querySelector("#record-return").addEventListener("click", () => {
      const 唱片 = this.当前墙面唱片();
      if (唱片) this.归还唱片(唱片);
    });
    document.querySelector("#record-rotate").addEventListener("click", () => {
      this.桌面持有物?.rotateY(Math.PI / 4);
    });
    document.querySelector("#record-insert").addEventListener("click", () => {
      const 唱片 = this.桌面持有物;
      if (!唱片 || !this.可装入查看唱片()) return;
      this.场景.attach(唱片);
      this.桌面持有物 = null;
      this.释放设备(唱片, this.声源.vinyl);
    });
    this.移开按钮 = document.querySelector("#move-projector");
    this.坐下按钮 = document.querySelector("#sit-chair");
    this.摘下耳机按钮 = document.querySelector("#remove-headphones");
    this.摘下耳机按钮.addEventListener("click", () => this.设置桌面耳机(false));
    this.移开按钮.addEventListener("click", () => {
      this.手动移开 = !this.手动移开;
      this.更新移开按钮();
    });
    document.querySelector("#close-info").addEventListener("click", () => this.关闭介绍());
    document.querySelectorAll("[data-channel]").forEach((滑杆) => 滑杆.addEventListener("input", () => {
      this.音频.音量[滑杆.dataset.channel] = Number(滑杆.value) / 100;
      滑杆.nextElementSibling.textContent = 滑杆.value + "%";
      this.音频.刷新音量();
      XRCore.track("volume", { channel: 滑杆.dataset.channel, value: Number(滑杆.value) / 100 });
      if (滑杆.dataset.channel === "ambience") this.音频.同步背景(true);
    }));
    document.querySelectorAll("[data-mute]").forEach((按钮) => 按钮.addEventListener("click", () => {
      const 静音 = this.音频.切换静音(按钮.dataset.mute);
      XRCore.track("mute", { channel: 按钮.dataset.mute, muted: 静音 });
      按钮.setAttribute("aria-pressed", String(静音));
      按钮.textContent = 静音 ? "恢复" : "静音";
      this.更新状态界面();
    }));
    document.querySelectorAll("[data-vinyl-step]").forEach((按钮) => 按钮.addEventListener("click", () => this.换唱片(Number(按钮.dataset.vinylStep))));
    document.querySelectorAll("[data-tape-step]").forEach((按钮) => 按钮.addEventListener("click", () => {
      this.音频.换磁带(Number(按钮.dataset.tapeStep));
    }));
    document.querySelectorAll("[data-film-step]").forEach((按钮) => 按钮.addEventListener("click", () => this.换放映(Number(按钮.dataset.filmStep))));
  }

  找命中(忽略设备 = null) {
    return this.射线.intersectObjects(this.设备数组, true).find(({ object }) => {
      for (let 节点 = object; 节点; 节点 = 节点.parent) if (!节点.visible || 节点 === 忽略设备) return false;
      return true;
    });
  }

  绑定手柄() {
    this.手柄数组.forEach((手柄) => {
      const 点 = [new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, -1)];
      const 几何 = new THREE.BufferGeometry().setFromPoints(点);
      const 线 = new THREE.Line(几何, new THREE.LineBasicMaterial({ color: 0xe2a260, transparent: true, opacity: .72 }));
      线.name = "交互射线";
      线.scale.z = 4;
      手柄.add(线);
      手柄.userData.交互射线 = 线;
      手柄.addEventListener("selectstart", () => this.处理手柄按下(手柄));
      手柄.addEventListener("selectend", () => this.处理手柄松开(手柄));
    });
  }

  从手柄检测(手柄) {
    const 原点 = new THREE.Vector3();
    const 方向 = new THREE.Vector3(0, 0, -1);
    手柄.getWorldPosition(原点);
    方向.applyQuaternion(手柄.getWorldQuaternion(new THREE.Quaternion())).normalize();
    this.射线.set(原点, 方向);
    this.射线.far = 5;
    return this.找命中();
  }

  处理手柄按下(手柄) {
    this.音频.背景解锁();
    if (this.VR交互?.press(手柄)) return;
    if (this.手柄持有物.has(手柄)) return;
    const 命中 = this.从手柄检测(手柄);
    const 设备 = 命中 && 获取设备根(命中.object);
    if (!设备) return;
    if ([...this.手柄持有物.values()].includes(设备)) return;
    if (设备.userData.槽位唱片) {
      this.归还唱片(设备.userData.槽位唱片);
      return;
    }
    this.显示介绍(设备);
    if (设备.userData.是否可拾取) {
      手柄.attach(设备);
      设备.position.set(0, -.03, -.25);
      设备.rotation.set(0, 0, 0);
      this.手柄持有物.set(手柄, 设备);
      this.开始携带(设备);
      this.显示提示(`已拿起：${设备.userData.名称}`);
    } else {
      this.触发设备(设备, 命中.object.userData.媒体动作);
    }
  }

  处理手柄松开(手柄) {
    if (this.VR交互?.release(手柄)) return;
    const 设备 = this.手柄持有物.get(手柄);
    if (!设备) return;
    if (设备.userData.槽位唱片) {
      this.归还唱片(设备.userData.槽位唱片);
      return;
    }
    this.场景.attach(设备);
    this.手柄持有物.delete(手柄);
    if (this.VR交互?.drop(设备, 手柄)) return;
    this.释放设备(设备);
  }

  处理桌面点击(事件) {
    const 矩形 = this.渲染器.domElement.getBoundingClientRect();
    this.鼠标.x = ((事件.clientX - 矩形.left) / 矩形.width) * 2 - 1;
    this.鼠标.y = -((事件.clientY - 矩形.top) / 矩形.height) * 2 + 1;
    this.射线.setFromCamera(this.鼠标, this.相机);
    if (this.桌面持有物) {
      const 设备 = this.桌面持有物;
      this.射线.far = 3.5;
      const 命中 = this.找命中(设备);
      const 点选设备 = 命中 && 获取设备根(命中.object);
      this.场景.attach(设备);
      this.桌面持有物 = null;
      this.释放设备(设备, 点选设备);
      return;
    }
    this.射线.far = 6;
    const 命中 = this.找命中();
    if (!命中) return;
    const 设备 = 获取设备根(命中.object);
    if (!设备) return;
    this.显示介绍(设备);
    if (设备.userData.标识 === "耳机") {
      this.设置桌面耳机(true);
    } else if (设备.userData.是否可拾取) {
      this.桌面携带锚点.attach(设备);
      设备.position.set(0, 0, 0);
      const 墙面唱片 = 设备.userData.墙面编号 !== undefined;
      设备.rotation.set(墙面唱片 ? Math.PI / 2 : 0, 墙面唱片 ? Math.PI / 2 : 0, 0);
      this.桌面持有物 = 设备;
      this.开始携带(设备);
      this.显示提示(`已拿起：${设备.userData.名称}，再次点击放下`);
    } else {
      this.触发设备(设备, 命中.object.userData.媒体动作);
    }
  }

  设置桌面耳机(佩戴) {
    if (佩戴) XRCore.goal("headphones");
    XRCore.track("headphones", { worn: 佩戴 });
    this.找设备("耳机").visible = !佩戴;
    this.摘下耳机按钮.hidden = !佩戴;
    this.状态.专属音频 = 佩戴;
    this.音频.设置专属模式(佩戴);
    this.更新状态界面();
    this.显示提示(佩戴 ? "已戴上耳机 · 近耳立体声" : "已摘下耳机 · 恢复房间外放");
  }

  当前墙面唱片() {
    const 唱片 = this.桌面持有物 || this.已装入唱片;
    return 唱片?.userData.墙面空位 ? 唱片 : null;
  }

  可装入查看唱片() {
    return this.相机.getWorldPosition(this.听众位置)
      .distanceTo(this.声源.vinyl.getWorldPosition(this.声源位置)) <= 3.5;
  }

  更新唱片查看() {
    const 唱片 = this.当前墙面唱片();
    this.唱片操作.hidden = !唱片 || this.渲染器.xr.isPresenting;
    if (!唱片) return;
    const 正在手持 = 唱片 === this.桌面持有物;
    document.querySelector("#record-view-title").textContent = 唱片.userData.名称 + (正在手持 ? " · 携带到唱片机旁可试听" : " · 已装入唱片机");
    document.querySelector("#record-rotate").hidden = !正在手持;
    const 装入按钮 = document.querySelector("#record-insert");
    装入按钮.hidden = !正在手持;
    装入按钮.disabled = !this.可装入查看唱片();
  }

  归还唱片(唱片) {
    if (this.已装入唱片 === 唱片) {
      this.已装入唱片 = null;
      this.状态.唱片已放置 = false;
      this.音频.设置唱片来源();
    }
    if (this.桌面持有物 === 唱片) this.桌面持有物 = null;
    for (const [手柄, 物品] of this.手柄持有物) {
      if (物品 === 唱片) this.手柄持有物.delete(手柄);
    }
    this.场景.attach(唱片);
    唱片.position.copy(唱片.userData.初始位置);
    唱片.rotation.copy(唱片.userData.初始旋转 || new THREE.Euler());
    唱片.userData.已放置 = false;
    唱片.userData.查看中 = false;
    if (唱片.userData.盘面材质) 唱片.userData.盘面材质.emissiveIntensity = 0;
    if (唱片.userData.墙面空位) 唱片.userData.墙面空位.visible = false;
    XRCore.track("record_return", { asset: 唱片.userData.标识 });
    this.更新状态界面();
    this.显示提示(唱片.userData.墙面空位 ? "唱片已放回墙面原位" : "原唱片已放回桌面");
  }

  开始携带(设备) {
    XRCore.track("pickup", { asset: 设备.userData.标识 });
    设备.userData.已放置 = false;
    if (设备.userData.墙面空位) {
      设备.userData.墙面空位.visible = true;
      设备.userData.查看中 = true;
      设备.userData.盘面材质.emissiveIntensity = .22;
    }
    if (设备.userData.标识 === "耳机" && !this.渲染器.xr.isPresenting) {
      XRCore.goal("headphones");
      this.状态.专属音频 = true;
      this.音频.设置专属模式(true);
      this.显示提示("耳机模式：专属音频");
    }
    this.同步放置状态(设备, false);
  }

  释放设备(设备, 点选设备 = null) {
    if (点选设备?.userData.槽位唱片) {
      if (点选设备.userData.槽位唱片 === 设备) {
        this.归还唱片(设备);
        return;
      }
      this.显示提示("请放回这张唱片原来的空位");
    }
    const 配置 = 设备.userData.配置引用;
    let 已吸附 = false;
    if (配置.归属目标) {
      const 目标 = this.设备数组.find((对象) => 对象.userData.标识 === 配置.归属目标);
      if (目标) {
        const 设备位置 = 设备.getWorldPosition(new THREE.Vector3());
        const 目标位置 = 目标.getWorldPosition(new THREE.Vector3());
        // 投影区需要隔着三脚架与机身放置胶片盒，桌面操作时给予稍宽的装载容差。
        const 有效吸附距离 = 设备.userData.标识 === "胶片盒" ? 2.5 : 吸附距离;
        if (点选设备 === 目标 || 设备位置.distanceTo(目标位置) < 有效吸附距离) {
          // 标签精灵不参与目标高度计算，避免物品被吸附到标签上方。
          const 停靠点 = 目标.userData.介质停靠点;
          const 目标半高 = { 黑胶唱片机: .2, 磁带录音机: .55, 胶片投影仪: .88 }[目标.userData.标识] || .35;
          设备.position.copy(停靠点 ? 目标.localToWorld(停靠点.clone()) : 目标位置.add(new THREE.Vector3(0, 目标半高 + .12, 0)));
          设备.rotation.set(0, 0, 0);
          设备.userData.已放置 = true;
          设备.userData.查看中 = false;
          if (设备.userData.盘面材质) 设备.userData.盘面材质.emissiveIntensity = 0;
          已吸附 = true;
          this.同步放置状态(设备, true);
          XRCore.track("load_media", { asset: 设备.userData.标识, target: 目标.userData.标识 });
          if (配置.归属目标 === "黑胶唱片机") XRCore.goal("record_loaded");
          this.显示提示(`${设备.userData.名称}已放置到${目标.userData.名称}`);
        }
      }
    }
    if (!已吸附) {
      if (设备.userData.墙面空位) {
        this.归还唱片(设备);
        return;
      }
      设备.userData.已放置 = false;
      this.同步放置状态(设备, false);
      if (设备.position.y < .08) 设备.position.y = .08;
      this.显示提示(`${设备.userData.名称}已放下`);
    }
    if (设备.userData.标识 === "耳机") {
      this.状态.专属音频 = false;
      this.音频.设置专属模式(false);
      设备.position.copy(设备.userData.初始位置);
      设备.rotation.set(0, 0, 0);
    }
    this.更新状态界面();
  }

  同步放置状态(设备, 已放置) {
    if (设备.userData.配置引用?.归属目标 === "黑胶唱片机") {
      if (已放置) {
        if (this.已装入唱片 && this.已装入唱片 !== 设备) this.归还唱片(this.已装入唱片);
        this.已装入唱片 = 设备;
        this.音频.设置唱片来源(设备.userData.墙面编号 ?? null);
        this.状态.唱片已放置 = true;
      } else if (this.已装入唱片 === 设备) {
        this.已装入唱片 = null;
        this.状态.唱片已放置 = false;
        this.音频.唱片.pause();
      }
    }
    if (设备.userData.标识 === "磁带") {
      this.状态.磁带已放置 = 已放置;
      if (!已放置) this.音频.磁带.pause();
    }
    if (设备.userData.标识 === "胶片盒") {
      this.状态.胶片已放置 = 已放置;
      if (!已放置) this.设置投影(false);
    }
    this.更新状态界面();
  }

  换唱片(方向) {
    this.音频.换曲(方向);
    XRCore.track("vinyl_track", { index: this.音频.当前曲目 });
    this.显示提示("已选曲：" + this.音频.当前唱片标题);
  }

  换放映(方向) {
    if (!this.放映.运行中) return this.显示提示("请先开启投影仪");
    this.放映.切换(方向);
    this.显示提示(this.放映.当前标题);
  }

  设置投影(开启) {
    XRCore.track("projection", { enabled: 开启 });
    if (开启) this.放映.开始();
    else {
      this.放映.停止();
      this.应用投影纹理(null);
    }
    if (this.灯光.投影光束) this.灯光.投影光束.visible = 开启;
    if (this.灯光.投影光源) this.灯光.投影光源.intensity = 开启 ? 1.15 : 0;
  }

  更新移开按钮() {
    const 已移开 = this.在观影区 || this.手动移开;
    this.移开按钮.setAttribute("aria-pressed", String(已移开));
    this.移开按钮.disabled = this.在观影区;
    this.移开按钮.textContent = this.在观影区 ? "离开观影区后自动归位" : (已移开 ? "投影仪归位" : "移开投影仪");
  }

  更新投影位置(帧间隔) {
    const 投影仪 = this.声源.film;
    const 原位 = 投影仪.userData.初始位置;
    const 幕布中心 = this.幕布.position;
    const 观众 = this.听众位置;
    const 在区域 = 观众.x > -4.45 && 观众.x < (this.在观影区 ? -.95 : -1.25)
      && Math.abs(观众.z - 幕布中心.z) < (this.在观影区 ? 1.17 : .91);
    if (在区域 !== this.在观影区) {
      this.在观影区 = 在区域;
      if (!在区域) this.手动移开 = false;
      this.更新移开按钮();
    }
    const 目标Z = this.在观影区 || this.手动移开 ? 原位.z - 2 : 原位.z;
    if (投影仪.position.z === 目标Z) return;
    const 平滑Z = THREE.MathUtils.damp(投影仪.position.z, 目标Z, 5.5, 帧间隔);
    投影仪.position.z = Math.abs(目标Z - 平滑Z) < .005 ? 目标Z : 平滑Z;
    投影仪.rotation.y = Math.atan2(投影仪.position.z - 幕布中心.z, 幕布中心.x - 投影仪.position.x);
    投影仪.userData.对准光束();
    if (this.胶片盒.userData.已放置) {
      this.胶片盒.position.copy(投影仪.userData.介质停靠点);
      投影仪.localToWorld(this.胶片盒.position);
    }
  }

  触发设备(设备, 动作) {
    const 标识 = 设备.userData.标识;
    if (标识 === "黑胶唱片机") {
      if (动作) return this.换唱片(动作);
      if (!this.状态.唱片已放置) return this.显示提示("请先把黑胶唱片放到唱片机上");
      this.音频.切换(this.音频.唱片);
    }
    if (标识 === "磁带录音机") {
      if (!this.状态.磁带已放置) return this.显示提示("请先把磁带放入录音机");
      this.音频.切换(this.音频.磁带);
    }
    if (标识 === "老式台灯") {
      this.状态.台灯开启 = !this.状态.台灯开启;
      this.灯光.台灯光源.intensity = this.状态.台灯开启 ? this.灯光.台灯光源.userData.开启亮度 : 0;
      const 灯罩材质 = 设备.userData.灯罩网格.material;
      灯罩材质.emissiveIntensity = this.状态.台灯开启 ? .82 : .04;
      this.显示提示(this.状态.台灯开启 ? "台灯已点亮" : "台灯已关闭");
    }
    if (标识 === "胶片投影仪") {
      if (动作) return this.换放映(动作);
      if (!this.状态.胶片已放置) return this.显示提示("请先把胶片盒放到投影仪上");
      this.设置投影(!this.放映.运行中);
      this.显示提示(this.放映.运行中 ? "开始放映：" + this.放映.当前标题 : "投影仪已关闭");
    }
    this.更新状态界面();
  }

  显示介绍(设备) {
    this.VR交互?.describe(设备);
    const 标识 = 设备.userData.标识;
    document.querySelector("#vinyl-controls").hidden = 设备.userData.标识 !== "黑胶唱片机";
    document.querySelector("#tape-controls").hidden = 设备.userData.标识 !== "磁带录音机";
    document.querySelector("#film-controls").hidden = 设备.userData.标识 !== "胶片投影仪";
    this.移开按钮.hidden = 标识 !== "胶片投影仪";
    this.坐下按钮.hidden = 标识 !== "复古扶手椅" || this.已坐下 || this.渲染器.xr.isPresenting;
    this.信息面板.classList.add("device-name");
    this.信息面板.classList.toggle("device-controls", Boolean(设备.userData.墙面空位) || ["黑胶唱片机", "磁带录音机", "胶片投影仪"].includes(设备.userData.标识));
    this.信息眉题.textContent = "Studio Archive";
    this.信息标题.textContent = 设备.userData.名称;
    this.信息说明.textContent = 设备.userData.描述;
    this.信息动作.textContent = 设备.userData.墙面空位 ? "点击取下，可转动查看，也可装入唱片机试听" : 标识 === "耳机"
      ? "点击佩戴，上方按钮可摘下"
      : 标识 === "复古扶手椅" ? "坐下观影时，按「起身」恢复原视角" : (设备.userData.是否可拾取 ? "点击拿起 / 再次点击放下" : "点击触发设备功能");
    this.信息面板.classList.add("open");
    this.信息面板.setAttribute("aria-hidden", "false");
  }

  应用投影纹理(纹理) {
    const 材质 = this.幕布.material;
    材质.map = 纹理;
    材质.opacity = 纹理 ? .98 : 0;
    材质.needsUpdate = true;
    if (!纹理) this.幕布.scale.set(1, 1, 1);
  }

  调整幕布比例(纹理) {
    const 图片 = 纹理?.image;
    const 宽 = 图片?.videoWidth || 图片?.width;
    const 高 = 图片?.videoHeight || 图片?.height;
    if (!宽 || !高) return;
    const 图片比例 = 宽 / 高;
    const 幕布比例 = 2.5 / 1.48;
    if (图片比例 > 幕布比例) this.幕布.scale.set(1, 幕布比例 / 图片比例, 1);
    else this.幕布.scale.set(图片比例 / 幕布比例, 1, 1);
  }

  显示帮助() {
    this.信息面板.classList.remove("device-controls", "device-name");
    document.querySelector("#vinyl-controls").hidden = true;
    document.querySelector("#tape-controls").hidden = true;
    document.querySelector("#film-controls").hidden = true;
    this.移开按钮.hidden = true;
    this.坐下按钮.hidden = true;
    this.信息眉题.textContent = "操作指南";
    this.信息标题.textContent = "在工作室中漫游";
    this.信息说明.textContent = "桌面端：按住鼠标左键拖拽环视，WASD 或方向键移动，滚轮前后行走；轻点设备进行交互，可拾取物再次点击即可放下。VR：扳机抓取，左手拇指杆前推瞄准地面，松开瞬移。";
    this.信息动作.textContent = "先装入介质，再开启设备。靠近幕布正面时投影仪会侧移。右侧「音量」可分别调节或静音。";
    this.信息面板.classList.add("open");
    this.信息面板.setAttribute("aria-hidden", "false");
  }

  关闭介绍() {
    this.信息面板.classList.remove("open");
    this.信息面板.setAttribute("aria-hidden", "true");
  }

  显示提示(文字) {
    if (this.VR交互 && this.渲染器.xr.isPresenting) this.VR交互.notice(文字);
    clearTimeout(this.提示计时器);
    this.提示框.textContent = 文字;
    this.提示框.classList.add("show");
    this.提示计时器 = setTimeout(() => this.提示框.classList.remove("show"), 2200);
  }

  更新状态界面() {
    document.querySelector("#status-vinyl").textContent = this.状态.唱片已放置 ? (this.音频.唱片.paused ? "已就位" : "播放中") : "待放置";
    document.querySelector("#status-tape").textContent = this.状态.磁带已放置 ? (this.音频.磁带.paused ? "已就位" : "播放中") : "待放置";
    document.querySelector("#status-film").textContent = this.状态.胶片已放置 ? (this.放映.运行中 ? "放映中" : "已就位") : "待放置";
    document.querySelector("#status-audio").textContent = this.状态.专属音频 ? "耳机专属" : "空间外放";
    document.querySelector("#vinyl-track").textContent = this.音频.当前唱片标题;
    document.querySelector("#tape-track").textContent = (this.音频.当前磁带 + 1) + " / " + 磁带曲目.length + " · " + 磁带曲目[this.音频.当前磁带].标题;
    document.querySelector("#film-track").textContent = this.放映.运行中 ? this.放映.当前标题 : "待放映 · 三段视频和六张幻灯片";
    document.querySelector("#ambience-state").textContent = this.音频.背景.paused ? "背景音乐已暂停" : "背景音乐播放中";
    this.更新唱片查看();
  }

  切换墙灯(方向) {
    const 状态字段 = `${方向}墙灯开启`;
    const 灯光字段 = `${方向}墙展灯`;
    const 按钮 = document.querySelector(方向 === "左" ? "#left-wall-light" : "#right-wall-light");
    this.状态[状态字段] = !this.状态[状态字段];
    const 开启 = this.状态[状态字段];
    const 灯 = this.灯光[灯光字段];
    灯.intensity = 开启 ? 灯.userData.开启亮度 : 0;
    按钮.classList.toggle("active", 开启);
    按钮.setAttribute("aria-pressed", String(开启));
    按钮.textContent = `${方向}墙灯 · ${开启 ? "开" : "关"}`;
    this.显示提示(`${方向}侧展陈灯已${开启 ? "打开" : "关闭"}`);
  }

  复位物品() {
    XRCore.track("reset_objects");
    this.设备数组.filter(设备 => 设备.userData.墙面空位).forEach(唱片 => this.归还唱片(唱片));
    ["黑胶唱片", "磁带", "耳机", "胶片盒"].forEach((标识) => {
      const 设备 = this.设备数组.find((对象) => 对象.userData.标识 === 标识);
      if (!设备) return;
      this.场景.attach(设备);
      设备.position.copy(设备.userData.初始位置);
      设备.rotation.set(0, 0, 0);
      设备.userData.已放置 = false;
      设备.visible = true;
    });
    this.桌面持有物 = null;
    this.手柄持有物.clear();
    this.状态.唱片已放置 = false;
    this.状态.磁带已放置 = false;
    this.状态.胶片已放置 = false;
    this.状态.专属音频 = false;
    this.摘下耳机按钮.hidden = true;
    this.音频.唱片.pause();
    this.已装入唱片 = null;
    this.音频.设置唱片来源();
    this.音频.磁带.pause();
    this.音频.换磁带(-this.音频.当前磁带, false);
    this.音频.换曲(-this.音频.当前曲目, false);
    this.音频.设置专属模式(false);
    this.设置投影(false);
    this.手动移开 = false;
    this.更新移开按钮();
    this.更新状态界面();
    this.显示提示("可拾取物品已复位");
  }

  更新(时间, 帧间隔) {
    const { vinyl: 唱片机, tape: 录音机 } = this.声源;
    const 听众相机 = this.相机;
    听众相机.getWorldPosition(this.听众位置);
    this.更新投影位置(帧间隔);
    if (!this.音频.唱片.paused && !this.音频.唱片.ended) {
      唱片机.userData.转盘网格.rotation.y += 帧间隔 * 2.4;
      const 唱片 = this.已装入唱片;
      if (唱片?.userData.已放置) 唱片.rotation.y += 帧间隔 * 2.4;
    }
    if (!this.音频.磁带.paused && !this.音频.磁带.ended) 录音机.userData.卷轴网格数组.forEach((卷轴, i) => { 卷轴.rotation.z += 帧间隔 * (i ? -4.4 : 4.4); });
    if (!this.下次更新音量 || 时间 >= this.下次更新音量) {
      this.下次更新音量 = 时间 + 90;
      for (const [标识, 声源] of Object.entries(this.声源)) {
        声源.getWorldPosition(this.声源位置);
        const 距离 = this.声源位置.distanceTo(this.听众位置);
        听众相机.worldToLocal(this.声源位置);
        const 水平距离 = Math.hypot(this.声源位置.x, this.声源位置.z);
        const 声像 = .78 * this.声源位置.x / Math.max(.25, 水平距离);
        this.音频.设置房间声源(标识, 距离, 声像);
      }
      this.音频.刷新音量();
      this.更新唱片查看();
    }
    if (this.放映.运行中) {
      this.放映.更新(时间);
      const 当前纹理 = this.放映.当前纹理;
      if (this.幕布.material.map !== 当前纹理) this.应用投影纹理(当前纹理);
      this.调整幕布比例(当前纹理);
      const 闪烁 = .92 + Math.sin(时间 * .014) * .06 + Math.sin(时间 * .041) * .025;
      if (当前纹理) this.幕布.material.opacity = .97 + (闪烁 - .92) * .1;
      if (this.灯光.投影光束) this.灯光.投影光束.material.opacity = .09 * 闪烁;
      if (this.灯光.投影光源) this.灯光.投影光源.intensity = 1.12 * 闪烁;
    }
  }
}
