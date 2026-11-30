export function 绑定面板拖动() {
  for (const 手柄 of document.querySelectorAll("[data-drag-panel]")) {
    const 面板 = document.querySelector(手柄.dataset.dragPanel);
    let 起点 = null;
    let 已移动 = false;

    const 移到 = (x, y) => {
      const 矩形 = 面板.getBoundingClientRect();
      const 左边 = Math.max(6, Math.min(x, window.innerWidth - 矩形.width - 6));
      const 顶边 = Math.max(6, Math.min(y, window.innerHeight - 矩形.height - 6));
      Object.assign(面板.style, {
        left: 左边 + "px", top: 顶边 + "px", right: "auto", bottom: "auto", transform: "none"
      });
      已移动 = true;
    };

    手柄.addEventListener("pointerdown", (事件) => {
      if (事件.button !== 0) return;
      const 矩形 = 面板.getBoundingClientRect();
      起点 = { x: 事件.clientX - 矩形.left, y: 事件.clientY - 矩形.top };
      面板.classList.add("panel-dragging");
      手柄.setPointerCapture(事件.pointerId);
      事件.preventDefault();
    });
    手柄.addEventListener("pointermove", (事件) => {
      if (起点) 移到(事件.clientX - 起点.x, 事件.clientY - 起点.y);
    });
    const 结束 = () => { 起点 = null; 面板.classList.remove("panel-dragging"); };
    手柄.addEventListener("pointerup", 结束);
    手柄.addEventListener("pointercancel", 结束);
    手柄.addEventListener("lostpointercapture", 结束);
    手柄.addEventListener("keydown", (事件) => {
      const 方向 = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[事件.code];
      if (!方向) return;
      事件.preventDefault();
      事件.stopPropagation();
      const 矩形 = 面板.getBoundingClientRect();
      const 步长 = 事件.shiftKey ? 36 : 12;
      移到(矩形.left + 方向[0] * 步长, 矩形.top + 方向[1] * 步长);
    });
    const 限位 = () => {
      if (!已移动 || 面板.hidden) return;
      const 矩形 = 面板.getBoundingClientRect();
      if (矩形.width && 矩形.height) 移到(矩形.left, 矩形.top);
    };
    window.addEventListener("resize", 限位);
    new ResizeObserver(限位).observe(面板);
  }
}
