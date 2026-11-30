import * as THREE from "three";

const 新建画布 = (宽 = 512, 高 = 512) => {
  const 画布 = document.createElement("canvas");
  画布.width = 宽;
  画布.height = 高;
  return [画布, 画布.getContext("2d")];
};

const 制成纹理 = (画布, 重复X = 1, 重复Y = 1) => {
  const 纹理 = new THREE.CanvasTexture(画布);
  纹理.colorSpace = THREE.SRGBColorSpace;
  纹理.wrapS = THREE.RepeatWrapping;
  纹理.wrapT = THREE.RepeatWrapping;
  纹理.repeat.set(重复X, 重复Y);
  纹理.anisotropy = 4;
  return 纹理;
};

const 随机数 = (种子) => {
  const x = Math.sin(种子 * 127.1) * 43758.5453;
  return x - Math.floor(x);
};

export function 创建木纹纹理(重复X = 4, 重复Y = 4) {
  const [画布, 笔] = 新建画布();
  const 渐变 = 笔.createLinearGradient(0, 0, 512, 0);
  渐变.addColorStop(0, "#472719");
  渐变.addColorStop(.45, "#815137");
  渐变.addColorStop(1, "#3b2118");
  笔.fillStyle = 渐变;
  笔.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 110; i += 1) {
    const y = 随机数(i + 3) * 512;
    const 波 = 5 + 随机数(i + 20) * 16;
    笔.beginPath();
    笔.moveTo(0, y);
    for (let x = 0; x <= 512; x += 12) 笔.lineTo(x, y + Math.sin(x * .025 + i) * 波);
    笔.strokeStyle = `rgba(${35 + i % 22}, 16, 9, ${.08 + 随机数(i) * .15})`;
    笔.lineWidth = .6 + 随机数(i + 40) * 2;
    笔.stroke();
  }
  return 制成纹理(画布, 重复X, 重复Y);
}

export function 创建墙纸纹理() {
  const [画布, 笔] = 新建画布(256, 256);
  笔.fillStyle = "#6d5442";
  笔.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 32) {
    for (let x = 0; x < 256; x += 32) {
      笔.strokeStyle = "rgba(231,197,143,.10)";
      笔.lineWidth = 1.4;
      笔.beginPath();
      笔.arc(x + 16, y + 16, 10, 0, Math.PI * 2);
      笔.moveTo(x + 16, y + 2);
      笔.lineTo(x + 16, y + 30);
      笔.moveTo(x + 2, y + 16);
      笔.lineTo(x + 30, y + 16);
      笔.stroke();
    }
  }
  const 纹理 = 制成纹理(画布, 6, 3);
  return 纹理;
}

export function 创建金属纹理() {
  const [画布, 笔] = 新建画布(256, 256);
  const 渐变 = 笔.createLinearGradient(0, 0, 256, 0);
  渐变.addColorStop(0, "#4e4540");
  渐变.addColorStop(.48, "#a99c87");
  渐变.addColorStop(.54, "#5e554d");
  渐变.addColorStop(1, "#75685c");
  笔.fillStyle = 渐变;
  笔.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 2) {
    笔.fillStyle = `rgba(255,255,255,${随机数(y) * .05})`;
    笔.fillRect(0, y, 256, 1);
  }
  return 制成纹理(画布);
}

export function 创建地毯纹理() {
  const [画布, 笔] = 新建画布();
  笔.fillStyle = "#6e2725";
  笔.fillRect(0, 0, 512, 512);
  笔.strokeStyle = "#c58a55";
  笔.lineWidth = 10;
  笔.strokeRect(24, 24, 464, 464);
  笔.lineWidth = 3;
  笔.strokeRect(45, 45, 422, 422);
  for (let i = 0; i < 9; i += 1) {
    笔.save();
    笔.translate(256, 256);
    笔.rotate(i * Math.PI / 4);
    笔.strokeStyle = "rgba(232,188,120,.38)";
    笔.strokeRect(-62, -62, 124, 124);
    笔.restore();
  }
  return 制成纹理(画布);
}

export function 创建黑胶纹理() {
  const [画布, 笔] = 新建画布();
  笔.fillStyle = "#11100f";
  笔.fillRect(0, 0, 512, 512);
  笔.translate(256, 256);
  for (let r = 28; r < 250; r += 5) {
    笔.strokeStyle = r % 15 === 0 ? "rgba(255,255,255,.13)" : "rgba(255,255,255,.045)";
    笔.beginPath();
    笔.arc(0, 0, r, 0, Math.PI * 2);
    笔.stroke();
  }
  笔.fillStyle = "#a33e2e";
  笔.beginPath();
  笔.arc(0, 0, 56, 0, Math.PI * 2);
  笔.fill();
  笔.fillStyle = "#e4c79b";
  笔.textAlign = "center";
  笔.font = "bold 20px serif";
  笔.fillText("留声", 0, 6);
  return 制成纹理(画布);
}

export function 创建彩色唱片纹理(主题 = "琥珀") {
  const 主题表 = {
    琥珀: ["#a94626", "#ef9a45", "#f4ddaa"],
    湖蓝: ["#23798e", "#68cfdb", "#f3ead7"],
    樱粉: ["#a43e69", "#ef87a3", "#f8e4ca"],
    墨绿: ["#245b4e", "#68a47f", "#f0cf76"],
    奶油: ["#d4c595", "#f2e5bd", "#3b554d"],
    紫晶: ["#593c79", "#a873bd", "#f2c568"]
  };
  const [深色, 亮色, 标签色] = 主题表[主题] || 主题表.琥珀;
  const [画布, 笔] = 新建画布();
  const 渐变 = 笔.createRadialGradient(210, 190, 20, 256, 256, 280);
  渐变.addColorStop(0, 亮色);
  渐变.addColorStop(.45, 深色);
  渐变.addColorStop(1, "#161313");
  笔.fillStyle = 渐变;
  笔.fillRect(0, 0, 512, 512);
  笔.translate(256, 256);
  for (let r = 70; r < 250; r += 4) {
    笔.strokeStyle = r % 16 === 0 ? "rgba(255,255,255,.18)" : "rgba(255,255,255,.055)";
    笔.beginPath();
    笔.arc(0, 0, r, 0, Math.PI * 2);
    笔.stroke();
  }
  笔.fillStyle = 标签色;
  笔.beginPath();
  笔.arc(0, 0, 59, 0, Math.PI * 2);
  笔.fill();
  笔.strokeStyle = 深色;
  笔.lineWidth = 4;
  笔.beginPath();
  笔.arc(0, 0, 45, 0, Math.PI * 2);
  笔.stroke();
  笔.fillStyle = 深色;
  笔.textAlign = "center";
  笔.font = "bold 17px serif";
  笔.fillText("回 声", 0, -5);
  笔.font = "11px sans-serif";
  笔.fillText(主题.toUpperCase(), 0, 17);
  笔.fillStyle = "#171413";
  笔.beginPath();
  笔.arc(0, 0, 7, 0, Math.PI * 2);
  笔.fill();
  return 制成纹理(画布);
}

export function 创建唱片封套纹理(序号 = 0) {
  const 方案 = [
    ["#d9603d", "#162f38", "NIGHT\nDRIVE"],
    ["#e7c96f", "#543449", "CITY\nPOP"],
    ["#7fb8ad", "#f1dfbc", "BLUE\nROOM"],
    ["#9e5572", "#252439", "SLOW\nDANCE"],
    ["#df8153", "#416358", "SUNDAY\nTAPE"],
    ["#d9b9c4", "#356477", "PINK\nSKY"]
  ];
  const [底色, 图色, 标题] = 方案[序号 % 方案.length];
  const [画布, 笔] = 新建画布();
  笔.fillStyle = 底色;
  笔.fillRect(0, 0, 512, 512);
  笔.fillStyle = 图色;
  笔.beginPath();
  笔.arc(342, 182, 170, 0, Math.PI * 2);
  笔.fill();
  笔.strokeStyle = "rgba(255,255,255,.6)";
  笔.lineWidth = 7;
  for (let i = 0; i < 5; i += 1) 笔.strokeRect(32 + i * 21, 38 + i * 21, 340, 340);
  笔.fillStyle = "#fff5de";
  笔.font = "bold 58px Georgia, serif";
  笔.textAlign = "left";
  标题.split("\n").forEach((行, i) => 笔.fillText(行, 42, 405 + i * 55));
  笔.font = "18px sans-serif";
  笔.fillText(`ARCHIVE · ${1974 + 序号}`, 42, 70);
  return 制成纹理(画布);
}

export function 创建网孔纹理() {
  const [画布, 笔] = 新建画布(128, 128);
  笔.fillStyle = "#181817";
  笔.fillRect(0, 0, 128, 128);
  for (let y = 5; y < 128; y += 10) {
    for (let x = 5; x < 128; x += 10) {
      笔.fillStyle = "#6e6960";
      笔.beginPath();
      笔.arc(x + ((y / 10) % 2) * 4, y, 2.4, 0, Math.PI * 2);
      笔.fill();
    }
  }
  return 制成纹理(画布, 2, 2);
}

export function 创建收音机刻度纹理() {
  const [画布, 笔] = 新建画布(768, 128);
  const 渐变 = 笔.createLinearGradient(0, 0, 0, 128);
  渐变.addColorStop(0, "#ede3c7");
  渐变.addColorStop(1, "#bdb093");
  笔.fillStyle = 渐变;
  笔.fillRect(0, 0, 768, 128);
  笔.strokeStyle = "#4d4a43";
  笔.fillStyle = "#34312d";
  笔.textAlign = "center";
  for (let i = 0; i <= 20; i += 1) {
    const x = 35 + i * 35;
    笔.lineWidth = i % 5 === 0 ? 3 : 1;
    笔.beginPath();
    笔.moveTo(x, 52);
    笔.lineTo(x, i % 5 === 0 ? 88 : 74);
    笔.stroke();
    if (i % 4 === 0) {
      笔.font = "18px sans-serif";
      笔.fillText(String(72 + i * 2), x, 110);
    }
  }
  笔.font = "bold 18px sans-serif";
  笔.textAlign = "left";
  笔.fillText("FM · STEREO", 22, 28);
  笔.fillStyle = "#bd4d38";
  笔.fillRect(472, 35, 4, 72);
  return 制成纹理(画布);
}

export function 创建磁带标签纹理(主题 = "蓝") {
  const 配色 = 主题 === "紫" ? ["#8e3b8f", "#ef91cf"] : ["#268ca5", "#75d8df"];
  const [画布, 笔] = 新建画布(512, 320);
  笔.clearRect(0, 0, 512, 320);
  笔.fillStyle = "rgba(255,255,255,.13)";
  笔.fillRect(0, 0, 512, 320);
  笔.fillStyle = 配色[0];
  笔.fillRect(18, 18, 476, 58);
  笔.fillStyle = "#f7f0dd";
  笔.font = "bold 29px sans-serif";
  笔.textAlign = "left";
  笔.fillText("STUDIO COLOR · TYPE I", 34, 57);
  笔.fillStyle = 配色[1];
  笔.fillRect(18, 248, 476, 48);
  笔.fillStyle = "#271d25";
  笔.font = "bold 25px sans-serif";
  笔.fillText("A   74     LET'S PLAY", 36, 280);
  return 制成纹理(画布);
}

export function 创建唱片机内衬纹理() {
  const [画布, 笔] = 新建画布(768, 440);
  const 渐变 = 笔.createLinearGradient(0, 0, 768, 440);
  渐变.addColorStop(0, "#efe7d1");
  渐变.addColorStop(1, "#cfc3a6");
  笔.fillStyle = 渐变;
  笔.fillRect(0, 0, 768, 440);
  笔.strokeStyle = "rgba(53,139,145,.2)";
  笔.lineWidth = 3;
  for (let r = 55; r < 360; r += 34) {
    笔.beginPath();
    笔.arc(384, 445, r, Math.PI, Math.PI * 2);
    笔.stroke();
  }
  笔.strokeStyle = "#3f999c";
  笔.lineWidth = 5;
  笔.strokeRect(24, 24, 720, 392);
  笔.fillStyle = "#283735";
  笔.textAlign = "center";
  笔.font = "bold 68px Georgia, serif";
  笔.fillText("ECHOTONE", 384, 190);
  笔.fillStyle = "#b9583e";
  笔.fillRect(270, 218, 228, 5);
  笔.fillStyle = "#53625d";
  笔.font = "23px sans-serif";
  笔.fillText("PORTABLE STEREO · 1978", 384, 265);
  笔.font = "18px serif";
  笔.fillText("把今天留在唱针经过的地方", 384, 322);
  return 制成纹理(画布);
}

export function 创建海报纹理(标题, 副题, 配色 = ["#1c2728", "#d06b3e"]) {
  const [画布, 笔] = 新建画布(384, 512);
  const 渐变 = 笔.createLinearGradient(0, 0, 384, 512);
  渐变.addColorStop(0, 配色[0]);
  渐变.addColorStop(1, 配色[1]);
  笔.fillStyle = 渐变;
  笔.fillRect(0, 0, 384, 512);
  笔.strokeStyle = "rgba(242,219,174,.75)";
  笔.lineWidth = 5;
  笔.strokeRect(22, 22, 340, 468);
  笔.beginPath();
  笔.arc(192, 205, 105, 0, Math.PI * 2);
  笔.strokeStyle = "rgba(245,224,188,.34)";
  笔.lineWidth = 35;
  笔.stroke();
  笔.fillStyle = "#f0d9ae";
  笔.textAlign = "center";
  笔.font = "bold 44px serif";
  笔.fillText(标题, 192, 354);
  笔.font = "18px sans-serif";
  笔.letterSpacing = "4px";
  笔.fillText(副题, 192, 395);
  return 制成纹理(画布);
}

export function 创建文字精灵(文字, 颜色 = "#f4dfb8", 字体 = "51px 'VocalTide Rascal', Georgia, serif") {
  const [画布, 笔] = 新建画布(512, 128);
  笔.fillStyle = "rgba(24,15,12,.88)";
  笔.beginPath();
  笔.roundRect(12, 12, 488, 104, 14);
  笔.fill();
  笔.strokeStyle = "rgba(217,146,80,.7)";
  笔.lineWidth = 3;
  笔.stroke();
  笔.fillStyle = 颜色;
  笔.textAlign = "center";
  笔.textBaseline = "middle";
  笔.font = 字体;
  笔.fillText(文字, 256, 65, 435);
  const 材质 = new THREE.SpriteMaterial({ map: 制成纹理(画布), transparent: true, depthWrite: false });
  const 精灵 = new THREE.Sprite(材质);
  精灵.scale.set(.88, .22, 1);
  精灵.name = `${文字}标签`;
  return 精灵;
}

export function 创建霓虹纹理() {
  const [画布, 笔] = 新建画布(768, 220);
  笔.clearRect(0, 0, 768, 220);
  笔.textAlign = "center";
  笔.textBaseline = "middle";
  笔.font = "126px 'VocalTide Rascal', Georgia, serif";
  笔.shadowBlur = 32;
  笔.shadowColor = "#ff6a42";
  笔.strokeStyle = "#ff8c62";
  笔.lineWidth = 8;
  笔.strokeText("VocalTide", 384, 112, 665);
  笔.shadowBlur = 10;
  笔.strokeStyle = "#fff0cd";
  笔.lineWidth = 2;
  笔.strokeText("VocalTide", 384, 112, 665);
  return 制成纹理(画布);
}

export function 创建窗光纹理() {
  const [画布, 笔] = 新建画布(256, 320);
  const 渐变 = 笔.createLinearGradient(0, 0, 0, 320);
  渐变.addColorStop(0, "#ffd79a");
  渐变.addColorStop(1, "#b95838");
  笔.fillStyle = 渐变;
  笔.fillRect(0, 0, 256, 320);
  笔.fillStyle = "rgba(44,28,23,.72)";
  笔.fillRect(120, 0, 16, 320);
  笔.fillRect(0, 150, 256, 16);
  for (let i = 0; i < 45; i += 1) {
    笔.fillStyle = `rgba(255,243,205,${.05 + 随机数(i) * .16})`;
    笔.fillRect(随机数(i + 9) * 256, 随机数(i + 33) * 320, 2, 2);
  }
  return 制成纹理(画布);
}

export function 创建投影画面() {
  const [画布, 笔] = 新建画布(640, 360);
  const 纹理 = 制成纹理(画布);
  纹理.wrapS = THREE.ClampToEdgeWrapping;
  纹理.wrapT = THREE.ClampToEdgeWrapping;

  const 更新 = (时间) => {
    笔.fillStyle = "#d7c69a";
    笔.fillRect(0, 0, 640, 360);
    const x = 320 + Math.sin(时间 * .00028) * 100;
    笔.fillStyle = "#302d27";
    笔.beginPath();
    笔.arc(x, 150, 54, 0, Math.PI * 2);
    笔.fill();
    笔.fillRect(x - 9, 194, 18, 90);
    笔.beginPath();
    笔.moveTo(x, 215);
    笔.lineTo(x - 62, 285);
    笔.lineTo(x + 62, 285);
    笔.closePath();
    笔.fill();
    笔.fillStyle = "rgba(67,54,38,.7)";
    笔.fillRect(0, 300, 640, 60);
    for (let i = 0; i < 90; i += 1) {
      const px = 随机数(i + Math.floor(时间 / 80)) * 640;
      const py = 随机数(i + 500 + Math.floor(时间 / 100)) * 360;
      笔.fillStyle = `rgba(255,255,235,${随机数(i + 900) * .24})`;
      笔.fillRect(px, py, 1.5, 1.5);
    }
    笔.fillStyle = "rgba(48,39,31,.82)";
    笔.font = "18px 'Microsoft YaHei', sans-serif";
    笔.textAlign = "center";
    笔.fillText("一 九 七 八 · 私 人 影 像", 320, 335);
    纹理.needsUpdate = true;
  };
  更新(0);
  return { 纹理, 更新 };
}

export function 创建投影幻灯片() {
  const 文件列表 = Array.from({ length: 6 }, (_, i) => `../assets/projection/slide-${String(i + 1).padStart(2, "0")}.jpg`);
  const 加载器 = new THREE.TextureLoader();
  const 纹理组 = 文件列表.map((文件) => {
    const 纹理 = 加载器.load(new URL(文件, import.meta.url).href);
    纹理.colorSpace = THREE.SRGBColorSpace;
    纹理.wrapS = THREE.ClampToEdgeWrapping;
    纹理.wrapT = THREE.ClampToEdgeWrapping;
    纹理.minFilter = THREE.LinearMipmapLinearFilter;
    纹理.magFilter = THREE.LinearFilter;
    纹理.anisotropy = 4;
    return 纹理;
  });
  let 索引 = 0;
  let 上次切换 = 0;

  return {
    当前: () => 纹理组[索引],
    更新: (时间) => {
      if (!上次切换) 上次切换 = 时间;
      if (时间 - 上次切换 >= 5000) {
        索引 = (索引 + 1) % 纹理组.length;
        上次切换 = 时间;
      }
      return 纹理组[索引];
    },
    重置: () => {
      索引 = 0;
      上次切换 = 0;
      return 纹理组[0];
    }
  };
}
