/**
 * prepare-assets.mjs —— 把中文名画稿/音乐整理成 ASCII 文件名，供浏览器稳定加载
 * 只复制，不删除、不改动原文件。
 */
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const picDir = path.join(root, 'pic');
const bgmDir = path.join(root, 'bgm');
const artOut = path.join(root, 'assets', 'artworks');
const bgmOut = path.join(root, 'assets', 'bgm');
fs.mkdirSync(artOut, { recursive: true });
fs.mkdirSync(bgmOut, { recursive: true });

const pics = fs.readdirSync(picDir).filter(f => /\.(jpg|jpeg|png|webp)$/i.test(f));

/** 按关键词唯一匹配一个文件 */
function pick(keywords, exclude = []) {
  const hits = pics.filter(f => {
    if (/想要这张图/.test(f) && !keywords.includes('想要这张图')) return false;
    return keywords.every(k => f.includes(k)) && !exclude.some(k => f.includes(k));
  });
  if (hits.length !== 1) {
    throw new Error(`匹配失败 [${keywords.join('+')}] → ${hits.length} 个: ${hits.join(' | ')}`);
  }
  return hits[0];
}

const MAP = [
  ['A01', ['想要这张图']],
  ['A02', ['公式服约稿']],
  ['A03', ['神木煌煌']],
  ['A04', ['睡莲套']],
  ['A05', ['永恒的明艳']],
  ['A06', ['特别喜欢的几张官方稿件']],
  ['A07', ['粉毛约稿']],
  ['A08', ['_1_闪耀暖暖']],
  ['A09', ['暖暖3.0美图_3']],
  ['A10', ['暖暖3.0美图_5']],
  ['A11', ['暖暖3.0美图_1']],
  ['A12', ['希辞']],
  ['A13', ['暖暖官方约稿']],
  ['A14', ['创作阁的约稿']],
  ['A15', ['超多美图吧']],
  ['A16', ['米山舞×暖暖']],
  ['A17', ['米山舞居然']],
  ['A18', ['_1_醉酒于青山']],
  ['A19', ['_2_醉酒于青山']],
  ['A20', ['_6_醉酒于青山']],
  ['A21', ['神的约稿', '_2']],
  ['A22', ['神的约稿', '_3']],
  ['A23', ['神的约稿', '_4']],
];

const manifest = [];
for (const [id, kw] of MAP) {
  const src = pick(kw);
  const dest = path.join(artOut, `${id}.jpg`);
  fs.copyFileSync(path.join(picDir, src), dest);
  manifest.push({ id, src, dest: `assets/artworks/${id}.jpg` });
}

const tracks = [
  ['m01', ['星之殇']],
  ['m02', ['苍白的春天']],
  ['m03', ['献予荆棘之心']],
  ['m04', ['她之舞']],
  ['m05', ['彼方之舞']],
  ['m06', ['与我重逢之庭']],
];
const bgms = fs.readdirSync(bgmDir);
const music = [];
for (const [id, kw] of tracks) {
  const mp3 = bgms.find(f => /\.mp3$/i.test(f) && kw.every(k => f.includes(k)));
  const lrc = bgms.find(f => /\.lrc$/i.test(f) && kw.every(k => f.includes(k)));
  if (!mp3) throw new Error(`找不到音频 ${kw.join('+')}`);
  fs.copyFileSync(path.join(bgmDir, mp3), path.join(bgmOut, `${id}.mp3`));
  if (lrc) fs.copyFileSync(path.join(bgmDir, lrc), path.join(bgmOut, `${id}.lrc`));
  music.push({ id, mp3: `assets/bgm/${id}.mp3`, lrc: lrc ? `assets/bgm/${id}.lrc` : null, src: mp3 });
}

fs.writeFileSync(
  path.join(root, 'assets', 'manifest.json'),
  JSON.stringify({ artworks: manifest, music }, null, 2),
  'utf8'
);

console.log(`画稿 ${manifest.length} 张 → assets/artworks/`);
manifest.forEach(m => console.log(`  ${m.id}  ${m.src}`));
console.log(`音乐 ${music.length} 首 → assets/bgm/`);
music.forEach(m => console.log(`  ${m.id}  ${m.src}  ${m.lrc ? '+lrc' : '(无歌词)'}`));
