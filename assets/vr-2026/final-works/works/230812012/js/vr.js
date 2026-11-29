// 守灯人 · PICO Neo 3 WebXR 入口与手柄交互
// 左摇杆移动，右摇杆转向，右扳机交互/持续拉链，握把放下，左扳机提示。
(function () {
  'use strict';
  if (!window.LANTERN || !window.__demo) {
    console.warn('[vr] 主场景尚未就绪');
    return;
  }

  const { THREE, scene, camera, renderer, canvas, state, playerRig } = window.LANTERN;
  const demo = window.__demo;
  const vrButton = document.getElementById('vr-btn');
  const startVeil = document.getElementById('start');
  const objectiveEl = document.getElementById('objective-text');
  const toastEl = document.getElementById('toast');

  renderer.xr.enabled = true;
  renderer.xr.setReferenceSpaceType('local-floor');

  let session = null;
  let active = false;
  let beforeSession = null;
  let chainEntry = null;
  let earthEntry = null;
  let lastSnap = 0;
  let lastHoverAt = 0;
  let lastObjective = '';
  let lastToast = '';
  let messageUntil = 0;
  let endingPromptShown = false;

  const controllers = [];
  const rayOrigin = new THREE.Vector3();
  const rayDirection = new THREE.Vector3();
  const worldQuaternion = new THREE.Quaternion();
  const headDirection = new THREE.Vector3();
  const moveForward = new THREE.Vector3();
  const moveRight = new THREE.Vector3();

  function makeCanvasTexture(width, height) {
    const canvas2d = document.createElement('canvas');
    canvas2d.width = width;
    canvas2d.height = height;
    const texture = new THREE.CanvasTexture(canvas2d);
    texture.encoding = THREE.sRGBEncoding;
    texture.minFilter = THREE.LinearFilter;
    texture.magFilter = THREE.LinearFilter;
    return { canvas: canvas2d, context: canvas2d.getContext('2d'), texture };
  }

  function drawRoundedRect(context, x, y, width, height, radius) {
    const r = Math.min(radius, width / 2, height / 2);
    context.beginPath();
    context.moveTo(x + r, y);
    context.lineTo(x + width - r, y);
    context.quadraticCurveTo(x + width, y, x + width, y + r);
    context.lineTo(x + width, y + height - r);
    context.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
    context.lineTo(x + r, y + height);
    context.quadraticCurveTo(x, y + height, x, y + height - r);
    context.lineTo(x, y + r);
    context.quadraticCurveTo(x, y, x + r, y);
    context.closePath();
  }

  function makeTextPlane(width, height, worldWidth) {
    const surface = makeCanvasTexture(width, height);
    const material = new THREE.MeshBasicMaterial({
      map: surface.texture,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false
    });
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(worldWidth, worldWidth * height / width),
      material
    );
    mesh.renderOrder = 1000;
    mesh.userData.__editorHelper = true;
    mesh.visible = false;

    function setText(text, color) {
      const context = surface.context;
      const w = surface.canvas.width;
      const h = surface.canvas.height;
      context.clearRect(0, 0, w, h);
      const cut = Math.max(10, Math.round(h * 0.1));
      context.beginPath();
      context.moveTo(cut, 6);
      context.lineTo(w - cut, 6);
      context.lineTo(w - 6, cut);
      context.lineTo(w - 6, h - cut);
      context.lineTo(w - cut, h - 6);
      context.lineTo(cut, h - 6);
      context.lineTo(6, h - cut);
      context.lineTo(6, cut);
      context.closePath();
      const bg = context.createLinearGradient(0, 0, w, h);
      bg.addColorStop(0, 'rgba(20, 27, 36, 0.96)');
      bg.addColorStop(1, 'rgba(7, 11, 17, 0.92)');
      context.fillStyle = bg;
      context.fill();
      context.strokeStyle = 'rgba(200, 164, 106, 0.58)';
      context.lineWidth = 2;
      context.stroke();
      drawRoundedRect(context, 15, 15, w - 30, h - 30, 5);
      context.strokeStyle = 'rgba(152, 164, 180, 0.18)';
      context.lineWidth = 1;
      context.stroke();
      context.strokeStyle = 'rgba(227, 194, 138, 0.72)';
      context.beginPath();
      context.moveTo(w * 0.12, 7);
      context.lineTo(w * 0.88, 7);
      context.stroke();
      context.fillStyle = color || '#f0e6d2';
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      let fontSize = Math.round(h * 0.34);
      do {
        context.font = '500 ' + fontSize +
          'px "Noto Serif SC", "Songti SC", "Microsoft YaHei", serif';
        fontSize -= 2;
      } while (fontSize > 20 && context.measureText(text).width > w - 60);
      context.fillText(text, w / 2, h / 2);
      surface.texture.needsUpdate = true;
    }
    return { mesh, setText };
  }

  function makeControllerRay() {
    const geometry = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, 0, -1)
    ]);
    const material = new THREE.LineBasicMaterial({
      color: 0xc8a46a,
      transparent: true,
      opacity: 0.72,
      depthTest: false
    });
    const line = new THREE.Line(geometry, material);
    line.scale.z = 8;
    line.renderOrder = 900;
    line.userData.__editorHelper = true;
    return line;
  }

  function createController(index) {
    const controller = renderer.xr.getController(index);
    controller.name = 'XRController' + index;
    controller.visible = false;
    playerRig.add(controller);

    const grip = renderer.xr.getControllerGrip(index);
    grip.name = 'XRControllerGrip' + index;
    grip.visible = false;
    const gripMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.025, 0.038, 0.14, 12),
      new THREE.MeshStandardMaterial({
        color: 0x7c8798,
        metalness: 0.65,
        roughness: 0.42
      })
    );
    gripMesh.rotation.x = Math.PI / 2;
    gripMesh.userData.__editorHelper = true;
    grip.add(gripMesh);
    playerRig.add(grip);

    const line = makeControllerRay();
    controller.add(line);
    const label = makeTextPlane(640, 120, 0.68);
    label.mesh.position.set(0, -0.065, -0.72);
    controller.add(label.mesh);

    const entry = {
      index,
      controller,
      grip,
      line,
      label,
      inputSource: null,
      handedness: '',
      hover: null,
      lastLabel: ''
    };
    controllers.push(entry);

    controller.addEventListener('connected', event => {
      entry.inputSource = event.data;
      entry.handedness = event.data && event.data.handedness || '';
      entry.controller.visible = active;
      entry.grip.visible = active;
    });
    controller.addEventListener('disconnected', () => {
      entry.inputSource = null;
      entry.handedness = '';
      entry.hover = null;
      entry.label.mesh.visible = false;
      entry.controller.visible = false;
      entry.grip.visible = false;
    });
    controller.addEventListener('selectstart', () => onSelectStart(entry));
    controller.addEventListener('selectend', () => onSelectEnd(entry));
    controller.addEventListener('squeezestart', () => onSqueeze(entry));
    return entry;
  }

  createController(0);
  createController(1);

  function rightEntry() {
    const connected = controllers.filter(c => c.inputSource);
    const explicitRight = connected.find(c => c.handedness === 'right');
    if (explicitRight) return explicitRight;
    return connected[1] || connected[0] || controllers[1] || controllers[0];
  }

  function leftEntry() {
    const right = rightEntry();
    return controllers.find(c => c !== right && c.inputSource) ||
      controllers.find(c => c !== right) || controllers[0];
  }

  function controllerRay(entry, origin, direction) {
    if (!entry || !entry.controller.visible) return false;
    entry.controller.updateWorldMatrix(true, false);
    origin.setFromMatrixPosition(entry.controller.matrixWorld);
    entry.controller.getWorldQuaternion(worldQuaternion);
    direction.set(0, 0, -1).applyQuaternion(worldQuaternion).normalize();
    return true;
  }

  function interactionHit(entry) {
    if (!controllerRay(entry, rayOrigin, rayDirection)) return null;
    return demo.pickFromRay(rayOrigin, rayDirection, 45);
  }

  function ensureStarted() {
    startVeil.classList.add('hidden');
    document.body.classList.add('game-started');
    state.started = true;
    if (document.pointerLockElement) document.exitPointerLock();
  }

  function showVrMessage(text, seconds) {
    if (!active || !text) return;
    messagePanel.setText(text, '#ffe1b0');
    messagePanel.mesh.visible = true;
    messageUntil = performance.now() + (seconds || 2.6) * 1000;
  }

  function pulse(entry, intensity, duration) {
    const gamepad = entry && entry.inputSource && entry.inputSource.gamepad;
    const actuators = gamepad && gamepad.hapticActuators;
    if (!actuators || !actuators.length || !actuators[0].pulse) return;
    try {
      actuators[0].pulse(intensity, duration);
    } catch (ignored) {}
  }

  function onSelectStart(entry) {
    if (!active) return;
    pulse(entry, 0.28, 45);
    if (state.ending) {
      demo.continueVillageTour();
      showVrMessage('继续游览村庄', 1.8);
      return;
    }
    if (!state.started || state.frozen || state.cinematic || state.restoring) return;

    const hit = interactionHit(entry);
    entry.hover = hit;

    if (entry === leftEntry()) {
      if (hit && hit.object.userData.kind === 'earthTray') {
        demo.trialModules.earth.resetBall();
        showVrMessage('石球已回到起点刻印', 1.8);
      } else {
        showVrMessage(demo.getFireHint(), 4);
      }
      return;
    }

    if (!hit && state.windTrial.carrying < 0) {
      showVrMessage('手柄射线没有对准可交互物', 1.4);
      return;
    }

    if (entry === rightEntry() && hit) {
      const kind = hit.object.userData.kind;
      if (kind === 'earthTray' && !state.earthTrial.solved) {
        earthEntry = entry;
        demo.trialModules.earth.releaseTilt();
        demo.trialModules.earth.addTilt(0.01, 0);
        showVrMessage('用右摇杆倾斜石盘，松开扳机结束', 2.8);
        return;
      }
      if (kind === 'thunderOrb' && !state.thunderTrial.coverOpen) {
        if (demo.thunderChain.start(hit.object.userData.index)) {
          chainEntry = entry;
          showVrMessage('按住扳机牵引闪电链，避开红色漏电区', 3.2);
        }
        return;
      }
    }

    demo.interact(hit);
    if (hit) showVrMessage(demo.labelFor(hit.object.userData), 1.5);
  }

  function onSelectEnd(entry) {
    if (!active) return;
    if (chainEntry === entry) {
      chainEntry = null;
      demo.thunderChain.setRay(null, null);
      demo.thunderChain.release();
    }
    if (earthEntry === entry) {
      earthEntry = null;
      demo.trialModules.earth.releaseTilt();
    }
  }

  function onSqueeze(entry) {
    if (!active) return;
    pulse(entry, 0.2, 55);
    if (state.ending) {
      demo.continueVillageTour();
      return;
    }
    if (chainEntry === entry) {
      chainEntry = null;
      demo.thunderChain.setRay(null, null);
      demo.thunderChain.release();
      showVrMessage('闪电链已断开', 1.4);
      return;
    }
    if (earthEntry === entry) {
      earthEntry = null;
      demo.trialModules.earth.releaseTilt();
      showVrMessage('石盘已松开', 1.3);
      return;
    }
    demo.dropHeldObjects();
    showVrMessage('放下了手中的物品', 1.3);
  }

  function stick(entry) {
    const gamepad = entry && entry.inputSource && entry.inputSource.gamepad;
    const axes = gamepad && gamepad.axes;
    if (!axes || axes.length < 2) return { x: 0, y: 0 };
    if (axes.length >= 4) {
      const x = axes[2] || 0;
      const y = axes[3] || 0;
      if (Math.abs(x) + Math.abs(y) > 0.02) return { x, y };
    }
    return { x: axes[0] || 0, y: axes[1] || 0 };
  }

  function canStand(x, z) {
    if (!demo.isWalkable(x, z)) return false;
    const radius = 0.34;
    for (const collider of demo.colliders) {
      if (collider.when && !collider.when()) continue;
      if (x > collider.minX - radius && x < collider.maxX + radius &&
        z > collider.minZ - radius && z < collider.maxZ + radius) return false;
    }
    return true;
  }

  function moveRig(dx, dz) {
    const position = playerRig.position;
    if (canStand(position.x + dx, position.z + dz)) {
      position.x += dx;
      position.z += dz;
      return;
    }
    if (canStand(position.x + dx, position.z)) position.x += dx;
    if (canStand(position.x, position.z + dz)) position.z += dz;
  }

  function updateControllerHand() {
    const right = rightEntry();
    if (!right || !controllerRay(right, rayOrigin, rayDirection)) {
      window.__XR_HAND = { active: false };
      return;
    }
    right.controller.getWorldQuaternion(worldQuaternion);
    window.__XR_HAND = {
      active: true,
      position: rayOrigin.clone(),
      quaternion: worldQuaternion.clone(),
      direction: rayDirection.clone()
    };
  }

  function updateHover(now) {
    if (now - lastHoverAt < 80) return;
    lastHoverAt = now;
    for (const entry of controllers) {
      if (!entry.inputSource) continue;
      const hit = interactionHit(entry);
      entry.hover = hit;
      entry.line.material.color.setHex(hit ? 0xffd9a0 : 0xc8a46a);
      if (hit) {
        const text = demo.labelFor(hit.object.userData);
        if (text !== entry.lastLabel) {
          entry.lastLabel = text;
          entry.label.setText(text, '#ffd9a0');
        }
        entry.label.mesh.visible = true;
      } else {
        entry.lastLabel = '';
        entry.label.mesh.visible = false;
      }
    }
  }

  function updateLocomotion(dt, now) {
    const left = leftEntry();
    const right = rightEntry();
    const leftStick = stick(left);
    const rightStick = stick(right);

    if (!state.cinematic && !state.ending && !state.restoring) {
      const length = Math.hypot(leftStick.x, leftStick.y);
      if (length > 0.18) {
        camera.getWorldDirection(headDirection);
        headDirection.y = 0;
        if (headDirection.lengthSq() < 1e-5) headDirection.set(0, 0, -1);
        headDirection.normalize();
        moveForward.copy(headDirection).multiplyScalar(-leftStick.y);
        moveRight.set(headDirection.z, 0, -headDirection.x).multiplyScalar(leftStick.x);
        moveForward.add(moveRight);
        if (moveForward.lengthSq() > 1) moveForward.normalize();
        const speed = 3.7 * dt;
        moveRig(moveForward.x * speed, moveForward.z * speed);
      }
    }

    if (!earthEntry && Math.abs(rightStick.x) > 0.72 &&
      now - lastSnap > 360 && !state.cinematic) {
      playerRig.rotation.y -= Math.sign(rightStick.x) * Math.PI / 6;
      lastSnap = now;
    }

    if (earthEntry) {
      const earthStick = stick(rightEntry());
      demo.trialModules.earth.addTilt(earthStick.x * 260 * dt, -earthStick.y * 260 * dt);
    }
    if (chainEntry && controllerRay(chainEntry, rayOrigin, rayDirection)) {
      demo.thunderChain.setRay(rayOrigin, rayDirection);
    }
  }

  function updateVrPanels(now) {
    if (objectiveEl.textContent !== lastObjective) {
      lastObjective = objectiveEl.textContent;
      objectivePanel.setText(lastObjective, '#f5ead7');
    }
    objectivePanel.mesh.visible = true;

    if (toastEl.classList.contains('show') && toastEl.textContent !== lastToast) {
      lastToast = toastEl.textContent;
      showVrMessage(lastToast, 2.4);
    }
    if (!toastEl.classList.contains('show') && !lastToast) lastToast = '';
    if (state.ending && !endingPromptShown) {
      endingPromptShown = true;
      showVrMessage('村庄已复苏，按任意扳机继续游览', 5);
    } else if (!state.ending) {
      endingPromptShown = false;
    }
    if (messagePanel.mesh.visible && now > messageUntil) {
      messagePanel.mesh.visible = false;
    }
  }

  const objectivePanel = makeTextPlane(1024, 150, 0.96);
  objectivePanel.mesh.position.set(0, -0.255, -1.05);
  objectivePanel.mesh.visible = false;
  camera.add(objectivePanel.mesh);

  const messagePanel = makeTextPlane(1024, 140, 0.82);
  messagePanel.mesh.position.set(0, -0.13, -0.98);
  messagePanel.mesh.visible = false;
  camera.add(messagePanel.mesh);

  function beginSession(xrSession) {
    const startPosition = camera.getWorldPosition(new THREE.Vector3());
    camera.getWorldDirection(headDirection);
    const startYaw = Math.atan2(-headDirection.x, -headDirection.z);
    beforeSession = {
      x: startPosition.x,
      z: startPosition.z,
      yaw: startYaw
    };

    session = xrSession;
    active = true;
    window.__VR_ACTIVE = true;
    window.__XR_HAND = { active: false };
    ensureStarted();
    state.locked = false;
    if (document.pointerLockElement) document.exitPointerLock();

    playerRig.position.set(startPosition.x, 0, startPosition.z);
    playerRig.rotation.set(0, startYaw, 0);
    camera.position.set(0, 0, 0);
    camera.quaternion.identity();
    camera.rotation.order = 'YXZ';

    controllers.forEach(entry => {
      entry.controller.visible = true;
      entry.grip.visible = true;
    });
    vrButton.style.display = 'none';
    objectivePanel.mesh.visible = true;
    session.addEventListener('end', endSession, { once: true });
    showVrMessage('左摇杆移动 · 右摇杆转向 · 右扳机交互 · 握把放下', 5);
  }

  function endSession() {
    if (!active) return;
    const endPosition = camera.getWorldPosition(new THREE.Vector3());
    camera.getWorldDirection(headDirection);
    const endYaw = Math.atan2(-headDirection.x, -headDirection.z);

    active = false;
    session = null;
    chainEntry = null;
    earthEntry = null;
    window.__VR_ACTIVE = false;
    window.__XR_HAND = { active: false };
    controllers.forEach(entry => {
      entry.controller.visible = false;
      entry.grip.visible = false;
      entry.label.mesh.visible = false;
    });
    playerRig.position.set(0, 0, 0);
    playerRig.rotation.set(0, 0, 0);
    demo.setView(endPosition.x, endPosition.z, endYaw, 0);
    objectivePanel.mesh.visible = false;
    messagePanel.mesh.visible = false;
    vrButton.style.display = '';
    vrButton.disabled = false;
    vrButton.textContent = '进入VR';
    toastEl.textContent = '已退出 VR，可继续使用键鼠';
    toastEl.classList.add('show');
    setTimeout(() => toastEl.classList.remove('show'), 2200);
  }

  async function enterVr() {
    if (active) {
      if (session) await session.end();
      return;
    }
    if (!window.isSecureContext) {
      vrButton.textContent = 'VR 需要 localhost / HTTPS';
      return;
    }
    if (!navigator.xr) {
      vrButton.textContent = '浏览器不支持 WebXR';
      return;
    }
    try {
      vrButton.disabled = true;
      vrButton.textContent = '正在进入 VR...';
      const xrSession = await navigator.xr.requestSession('immersive-vr', {
        optionalFeatures: ['local-floor', 'bounded-floor', 'hand-tracking']
      });
      beginSession(xrSession);
      await renderer.xr.setSession(xrSession);
    } catch (error) {
      console.warn('[vr] 进入失败', error);
      if (session) {
        try { await session.end(); } catch (ignored) {}
      }
      if (active) endSession();
      else {
        window.__VR_ACTIVE = false;
        session = null;
        vrButton.disabled = false;
        vrButton.textContent = '进入VR';
      }
      showVrMessage('VR 启动失败，请检查头显连接和 WebXR 权限', 3);
    }
  }

  if (vrButton) {
    vrButton.addEventListener('click', enterVr);
    if (!window.isSecureContext) {
      vrButton.disabled = true;
      vrButton.textContent = 'VR 需要 localhost / HTTPS';
      vrButton.title = 'PICO 浏览器需要通过本机 localhost 或 HTTPS 打开页面';
    } else if (!navigator.xr) {
      vrButton.disabled = true;
      vrButton.textContent = '浏览器不支持 WebXR';
    } else {
      navigator.xr.isSessionSupported('immersive-vr').then(supported => {
        if (!supported) {
          vrButton.disabled = true;
          vrButton.textContent = '设备未连接 VR';
          vrButton.title = '请使用 PICO Neo 3 浏览器打开，并确认 WebXR 已启用';
        }
      }).catch(() => {
        vrButton.disabled = true;
        vrButton.textContent = 'VR 检测失败';
      });
    }
  }

  window.__VR_FRAME_HOOK = function (dt, now) {
    if (!active) return;
    updateControllerHand();
    updateLocomotion(dt, now);
    updateControllerHand();
    updateHover(now);
    updateVrPanels(now);
  };

  window.__VR_TEST = {
    controllers,
    isActive: () => active,
    canStand,
    stick,
    enter: enterVr,
    showMessage: showVrMessage
  };
  console.log('[vr] PICO Neo 3 WebXR 入口已加载');
})();
