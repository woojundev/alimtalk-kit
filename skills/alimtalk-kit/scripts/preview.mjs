#!/usr/bin/env node
// 템플릿 JSON(+이미지)을 카카오톡 말풍선처럼 그린 미리보기 PNG. 사용자 확인용이며 실제 카카오톡 화면과 픽셀 단위로 같지 않다.
// 사용: node preview.mjs tpl.json [tpl2.json ...] --out preview.png [--image a.png,b.png] [--vars '{"쪽수":"8"}'] [--channel 매쓰로픽] [--accent "#7B3FF2"]
//  --image: 템플릿 순서대로 쉼표로 구분(이미지형일 때). 없으면 이미지 영역을 그리지 않는다.
//  --vars: 본문 #{변수} 예시 값. 값이 없는 변수는 #{변수} 그대로 보인다.
import fs from 'node:fs';
import { parseArgs } from 'node:util';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { fontStr, loadFonts } from './lib/draw.mjs';

const { values: o, positionals: files } = parseArgs({
  allowPositionals: true,
  options: {
    out: { type: 'string' }, image: { type: 'string' }, vars: { type: 'string' },
    channel: { type: 'string', default: '채널' }, accent: { type: 'string', default: '#FEE500' }, help: { type: 'boolean' },
  },
});
if (o.help || !files.length || !o.out) {
  console.log('node preview.mjs tpl.json [tpl2.json ...] --out preview.png [--image a.png,b.png] [--vars JSON] [--channel 이름] [--accent "#RRGGBB"]');
  process.exit(o.help ? 0 : 2);
}
loadFonts();

const S = 2; // 레티나 배율
const COL = 300, GAP = 24, PAD = 20, BUBBLE_X = 44, IN = 14;
const vars = o.vars ? JSON.parse(o.vars) : {};
const images = (o.image ?? '').split(',').map((s) => s.trim());
const fill = (s) => (s ?? '').replace(/#\{([^}]*)\}/g, (m, k) => vars[k] ?? m);

const measure = createCanvas(1, 1).getContext('2d');
function wrap(text, font, width) {
  measure.font = font;
  const out = [];
  for (const para of text.split('\n')) {
    // 어절 단위로 줄바꿈하고, 한 어절이 한 줄보다 길 때만 글자 단위로 자른다.
    let line = '';
    for (const word of para.split(' ')) {
      const next = line ? `${line} ${word}` : word;
      if (measure.measureText(next).width <= width) { line = next; continue; }
      if (line) out.push(line);
      line = '';
      for (const ch of [...word]) {
        if (line && measure.measureText(line + ch).width > width) { out.push(line); line = ch; } else line += ch;
      }
    }
    out.push(line);
  }
  return out;
}

const W = COL - BUBBLE_X, TW = W - IN * 2;
const F = { body: fontStr(400, 14), extra: fontStr(400, 12), head: fontStr(700, 14), btn: fontStr(400, 14), name: fontStr(400, 13), title: fontStr(700, 18), sub: fontStr(400, 12) };
const cards = await Promise.all(files.map(async (f, i) => {
  const t = JSON.parse(fs.readFileSync(f, 'utf8'));
  const img = images[i] ? await loadImage(images[i]) : null;
  const body = wrap(fill(t.content), F.body, TW);
  const extra = t.extra ? wrap(t.extra, F.extra, TW) : [];
  const emph = t.emphasizeType === 'TEXT' ? { title: wrap(fill(t.emphasizeTitle), F.title, TW), sub: t.emphasizeSubtitle } : null;
  const btns = t.buttons ?? [];
  const h = 40 + (img ? W / 2 : 0) + (emph ? 20 + emph.title.length * 24 + 20 + 1 : 0) + IN + body.length * 22
    + (extra.length ? 10 + extra.length * 18 : 0) + IN + btns.length * 44;
  return { t, img, body, extra, emph, btns, h };
}));

const H = PAD * 2 + 30 + Math.max(...cards.map((c) => c.h));
const canvas = createCanvas((PAD * 2 + cards.length * COL + (cards.length - 1) * GAP) * S, H * S);
const ctx = canvas.getContext('2d');
ctx.scale(S, S);
ctx.fillStyle = '#B2C7D9';
ctx.fillRect(0, 0, canvas.width, canvas.height);
ctx.textBaseline = 'top';

function rr(x, y, w, h, r, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fill();
}
function text(s, x, y, font, color, align = 'left') {
  ctx.font = font; ctx.fillStyle = color; ctx.textAlign = align; ctx.fillText(s, x, y);
}

cards.forEach((c, i) => {
  const x0 = PAD + i * (COL + GAP);
  rr(x0, PAD, 36, 36, 14, o.accent);
  text([...o.channel][0] ?? '', x0 + 18, PAD + 10, F.head, '#FFFFFF', 'center');
  text(o.channel, x0 + BUBBLE_X, PAD + 2, F.name, '#333333');
  const bx = x0 + BUBBLE_X; let y = PAD + 24;
  ctx.save();
  ctx.beginPath(); ctx.roundRect(bx, y, W, c.h, 12); ctx.clip();
  ctx.fillStyle = '#FFFFFF'; ctx.fillRect(bx, y, W, c.h);
  ctx.fillStyle = '#FEE500'; ctx.fillRect(bx, y, W, 40);
  text('알림톡 도착', bx + IN, y + 12, F.head, '#191919');
  y += 40;
  if (c.img) { ctx.drawImage(c.img, bx, y, W, W / 2); y += W / 2; }
  ctx.restore();
  if (c.emph) {
    y += 20;
    if (c.emph.sub) text(c.emph.sub, bx + IN, y - 4, F.sub, '#888888');
    c.emph.title.forEach((l) => { y += 24; text(l, bx + IN, y - 14, F.title, '#191919'); });
    y += 20;
    ctx.fillStyle = '#EEEEEE'; ctx.fillRect(bx + IN, y, TW, 1); y += 1;
  }
  y += IN;
  c.body.forEach((l) => { text(l, bx + IN, y + 3, F.body, '#222222'); y += 22; });
  if (c.extra.length) { y += 10; c.extra.forEach((l) => { text(l, bx + IN, y + 2, F.extra, '#8A8A8A'); y += 18; }); }
  y += IN;
  c.btns.forEach((b) => { rr(bx + IN, y, TW, 36, 6, '#F2F2F2'); text(b.buttonName ?? '', bx + W / 2, y + 10, F.btn, '#191919', 'center'); y += 44; });
});

fs.writeFileSync(o.out, canvas.toBuffer('image/png'));
console.log(JSON.stringify({ path: o.out, templates: files.length }));
