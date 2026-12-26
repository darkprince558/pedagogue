/**
 * Writes the film as two HyperFrames compositions, wide and tall, from one script. It draws with the app's own
 * Listener component and stylesheet, so the character on screen is the character in the product.
 * There is no audio track, on purpose.
 */
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import katex from "katex";
import { renderToStaticMarkup } from "react-dom/server";
import React from "react";
import * as listenerModule from "../src/components/Listener";
import type { Mood } from "../src/components/Listener";
import type { AgeTier } from "../src/lib/listener-profile";

// The app is not an ES module package, so its default export arrives one level down here.
const Listener = ((listenerModule.default as unknown as { default?: typeof listenerModule.default }).default ?? listenerModule.default) as typeof listenerModule.default;

const DUR = 40;
const tl: string[] = [];
const at = (code: string) => tl.push(code);
const show = (sel: string, t: number, d = 0.32, y = 18) => at(`tl.fromTo(${JSON.stringify(sel)},{opacity:0,y:${y}},{opacity:1,y:0,duration:${d},ease:"power3.out"},${t});`);
const hide = (sel: string, t: number, d = 0.18) => at(`tl.to(${JSON.stringify(sel)},{opacity:0,duration:${d},ease:"power1.in"},${t});`);
const cut = (sel: string, o: 0 | 1, t: number) => at(`tl.set(${JSON.stringify(sel)},{opacity:${o}},${t});`);
const draw = (sel: string, t: number, d = 0.4) => at(`tl.fromTo(${JSON.stringify(sel)},{strokeDashoffset:1.2},{strokeDashoffset:0,duration:${d},ease:"power2.inOut"},${t}).set(${JSON.stringify(sel)},{opacity:1},${t});`);

const tex = (s: string) => katex.renderToString(s);
const MOODS: Mood[] = ["idle", "listening", "thinking", "lost", "partly", "got"];
/** Every mood is its own layer; the timeline cuts between them. */
const cast = (id: string, tier: AgeTier, glasses = false, moods = MOODS) =>
  `<div class="who" id="${id}">${moods.map((m) => `<div class="mood" id="${id}-${m}">${renderToStaticMarkup(<Listener tier={tier} glasses={glasses} mood={m} still lookAt={m === "listening" ? { x: 0.7, y: 0.9 } : undefined} />)}</div>`).join("")}</div>`;

const now: Record<string, Mood> = {};
/** Change of face, with a small physical reaction so it reads as one body. */
function mood(id: string, m: Mood, t: number) {
  if (now[id]) cut(`#${id}-${now[id]}`, 0, t);
  cut(`#${id}-${m}`, 1, t);
  now[id] = m;
  const el = JSON.stringify(`#${id}`);
  if (m === "got") at(`tl.to(${el},{keyframes:[{scaleY:0.9,scaleX:1.06,rotation:0,duration:0.1},{y:-46,scaleY:1.05,scaleX:0.96,duration:0.24,ease:"power2.out"},{y:0,scaleY:0.94,scaleX:1.04,duration:0.2,ease:"power2.in"},{scaleY:1,scaleX:1,duration:0.18}]},${t});`);
  else if (m === "lost") at(`tl.to(${el},{keyframes:[{rotation:-8,x:-10,duration:0.18,ease:"power2.out"},{rotation:-5,x:0,duration:0.3}]},${t});`);
  else at(`tl.to(${el},{keyframes:[{scaleY:0.96,scaleX:1.02,rotation:${m === "thinking" ? 3 : 0},duration:0.12},{scaleY:1,scaleX:1,duration:0.28}]},${t});`);
}

let chars = 0;
/** Text typed one character at a time. */
function typed(id: string, text: string, t: number, cps: number): string {
  const spans = [...text].map((c, i) => {
    const n = chars++;
    at(`tl.set("#c${n}",{opacity:1},${(t + i / cps).toFixed(3)});`);
    return `<span class="c" id="c${n}">${c}</span>`;
  });
  return `<p class="typed" id="${id}">${spans.join("")}</p>`;
}
const line = (id: string, text: string) => `<p class="say" id="${id}"><span>${text}</span></p>`;
function say(id: string, from: number, to: number) {
  show(`#${id}`, from, 0.28, 12);
  if (to < DUR) cut(`#${id}`, 0, to);
}
const TICK = (id: string) => `<svg viewBox="0 0 24 24" class="tick"><path id="${id}" pathLength="1" d="M4 13.5 Q7.5 16 9.5 20 Q13.5 10 21 4"/></svg>`;

/* ---------- Scene 1: the question, the bad answer, the better one ---------- */
at(`tl.set(".stage",{y:__LIFT__},0);`);
at(`tl.fromTo("#kid",{y:620},{y:0,duration:0.7,ease:"back.out(1.25)"},0.15);`);
mood("kid", "idle", 0);
at(`tl.fromTo("#bubble",{opacity:0,scale:0.9},{opacity:1,scale:1,duration:0.35,ease:"power3.out",transformOrigin:"0% 70%"},0.8);`);
say("q1", 0.85, 6.6);
show("#answer", 2.0);
mood("kid", "listening", 2.4);
const a1 = typed("a1", "It's f prime of x. You use the power rule.", 2.4, 17);
mood("kid", "thinking", 5.6);
mood("kid", "lost", 6.6);
say("q2", 6.65, 11.6);
cut("#a1", 0, 8.6);
mood("kid", "listening", 8.8);
const a2 = typed("a2", "You're in a car. The speedometer says how fast you're going right now.", 8.8, 27);
cut("#a2", 0, 13.9);
mood("kid", "thinking", 11.4);
mood("kid", "got", 12.0);
cut("#q2", 0, 11.6);
say("q3", 12.0, 14.4);
show("#dots", 12.0);
draw("#t1", 12.3);
draw("#t2", 12.7);
mood("kid", "partly", 14.4);
say("q4", 14.4, DUR);
const a3 = typed("a3", "Um", 16.4, 5) ;
at(`tl.to(".stage",{y:0,duration:0.6,ease:"power2.inOut"},17.3);`);
at(`tl.fromTo("#punch",{opacity:0,y:24},{opacity:1,y:0,duration:0.5,ease:"power3.out"},17.6);`);
cut("#s1", 0, 20.2);

/* ---------- Scene 2: the working ---------- */
cut("#s2", 1, 20.2);
show("#s2 h2", 20.3);
[0, 1, 2].forEach((i) => at(`tl.fromTo("#l${i}",{opacity:0,clipPath:"inset(0 100% 0 0)"},{opacity:1,clipPath:"inset(0 0% 0 0)",duration:0.55,ease:"power1.inOut"},${20.8 + i * 0.95});`));
draw("#w1", 22.4);
draw("#ring", 23.6, 0.5);
show("#note", 24.0);
at(`tl.to("#l2",{opacity:0,duration:0.15},25.8);`);
cut("#ringbox", 0, 25.8);
at(`tl.to("#note",{opacity:0,duration:0.15},25.8);`);
at(`tl.fromTo("#l3",{opacity:0,clipPath:"inset(0 100% 0 0)"},{opacity:1,clipPath:"inset(0 0% 0 0)",duration:0.6,ease:"power1.inOut"},26.0);`);
draw("#w2", 26.7);
cut("#s2", 0, 28.0);

/* ---------- Scene 3: it comes back ---------- */
cut("#s3", 1, 28.0);
show("#end", 28.1);
show("#s3 h2", 28.1);
at(`tl.fromTo("#rail",{scaleX:0},{scaleX:1,duration:0.9,ease:"power2.inOut",transformOrigin:"0% 50%"},28.6);`);
["Today", "1", "4", "8", "13"].forEach((_, i) => at(`tl.fromTo("#d${i}",{opacity:0,scaleY:0},{opacity:1,scaleY:1,duration:0.26,ease:"back.out(2)",transformOrigin:"50% 0%"},${28.8 + i * 0.2});`));
show("#exam", 30.0);
draw("#t3", 31.0, 0.45);
at(`tl.to("#endtext",{color:"#5a6474",duration:0.3},31.2);`);
at(`tl.fromTo("#strike",{scaleX:0},{scaleX:1,duration:0.4,ease:"power2.out",transformOrigin:"0% 50%"},31.2);`);
cut("#s3", 0, 32.6);

/* ---------- Scene 4: everyone else ---------- */
cut("#s4", 1, 32.6);
(["six", "teen", "prof"] as const).forEach((id, i) => {
  mood(id, "idle", 0);
  at(`tl.fromTo("#${id}",{y:700},{y:0,duration:0.55,ease:"back.out(1.2)"},${32.7 + i * 0.35});`);
  if (!i) show("#s4 h2", 32.7);
  show(`#n-${id}`, 32.95 + i * 0.35);
});
cut("#s4", 0, 35.6);

/* ---------- Scene 5: the name ---------- */
cut("#s5", 1, 35.6);
mood("last", "got", 35.9);
show("#s5 h1", 35.8);
show("#s5 p", 36.4);

const days = ["Today", "1", "4", "8", "13"].map((d, i) => `<div class="day d${i}" style="left:${[0, 9, 25, 46, 72][i]}%"><i id="d${i}"></i><span>${d}</span></div>`).join("");

const body = `
<section id="s1" class="pad">
  <div class="stage">
    ${cast("kid", "middle")}
    <div class="side">
      <div id="bubble">${line("q1", "What's a derivative?")}${line("q2", "What's a power rule? Is it a superpower?")}${line("q3", "Oh! So it's how fast right now!")}${line("q4", "But how can you be fast in zero seconds?")}</div>
      <div id="answer">${a1}${a2}${a3}</div>
      <div id="dots"><b>${TICK("t1")}</b><b>${TICK("t2")}</b><b></b><b></b><span>2 of 4 ideas landed</span></div>
    </div>
  </div>
  <h2 id="punch">There it is. The part you didn't know.</h2>
</section>
<section id="s2" class="pad">
  <h2>It checks your working too.</h2>
  <div class="work">
    <div class="row"><i></i><div id="l0">${tex("x^2 = 5x")}</div></div>
    <div class="row"><i>${TICK("w1")}</i><div id="l1">${tex("x \\cdot x = 5 \\cdot x")}</div></div>
    <div class="row"><i><span id="ringbox"><svg viewBox="0 0 24 24" class="ring"><path id="ring" pathLength="1" d="M12 2.5 A9.5 9 0 1 0 13 2.6"/></svg></span><span class="over">${TICK("w2")}</span></i><div class="swap"><div id="l2">${tex("x = 5")}</div><div id="l3">${tex("x = 5 \\;\\text{ or }\\; x = 0")}</div></div></div>
    <p id="note">A solution has gone missing.</p>
  </div>
</section>
<section id="s3">
  <h2>What you couldn't answer comes back.</h2>
  <div id="end"><i>${TICK("t3")}</i><span id="endtext">How can you be fast in zero seconds?<u id="strike"></u></span></div>
  <div class="cal"><div id="rail"></div>${days}<div id="exam"><svg viewBox="0 0 24 24"><path d="M5 5 L19 19 M19 5 L5 19"/></svg><span>Exam</span></div></div>
</section>
<section id="s4">
  <h2>Pick who's listening.</h2>
  <div class="trio">
    <figure>${cast("six", "middle", false, ["idle"])}<figcaption id="n-six">Eight-year-old</figcaption></figure>
    <figure>${cast("teen", "high", false, ["idle"])}<figcaption id="n-teen">Teenager</figcaption></figure>
    <figure>${cast("prof", "adult", true, ["idle"])}<figcaption id="n-prof">Professor</figcaption></figure>
  </div>
</section>
<section id="s5">
  ${cast("last", "middle", false, ["got"])}
  <h1>Pedagogue</h1>
  <p>Explain it until they get it.</p>
</section>`;

const css = (tall: boolean) => `
@font-face{font-family:"Atkinson";src:url("assets/atkinson.woff2") format("woff2");font-weight:200 800}
@font-face{font-family:"Shantell";src:url("assets/shantell.woff2") format("woff2");font-weight:300 800}
*{margin:0;box-sizing:border-box}
body{background:#f7f9ee}
#root{position:relative;overflow:hidden;width:${tall ? 1080 : 1920}px;height:${tall ? 1920 : 1080}px;background:#f7f9ee;color:#1b2330;font-family:"Atkinson";font-weight:450}
section{position:absolute;inset:0;padding:${tall ? "150px 80px" : "90px 130px"};background-color:#f7f9ee}
#s2,#s3,#s4,#s5{opacity:0}
#s4{background:#ffd23f}
.pad{background-color:#e9f0d3;background-image:linear-gradient(#cfddb0 2px,transparent 2px),linear-gradient(90deg,#cfddb0 2px,transparent 2px),linear-gradient(#dde7c3 1px,transparent 1px),linear-gradient(90deg,#dde7c3 1px,transparent 1px);background-size:120px 120px,120px 120px,24px 24px,24px 24px}
.who{position:relative;aspect-ratio:1;transform-origin:50% 91%}
.mood{position:absolute;inset:0;opacity:0}
.mood svg{width:100%;height:100%}
.stage{position:absolute;${tall ? "left:80px;right:80px;top:100px;display:flex;flex-direction:column-reverse;gap:30px" : "left:130px;right:130px;top:70px;display:grid;grid-template-columns:560px 1fr;gap:70px;align-items:end"}}
#kid{width:${tall ? "430px;margin-left:30px" : "560px"}}
#bubble{position:relative;height:${tall ? 430 : 380}px;background:#fff;border:7px solid #1b2330;border-radius:60px}
#bubble::before{content:"";position:absolute;width:52px;height:52px;background:#fff;border:solid #1b2330;border-width:0 0 7px 7px;${tall ? "left:240px;bottom:-31px;transform:rotate(-45deg)" : "left:-31px;top:62%;transform:rotate(45deg)"}}
.say{position:absolute;inset:0;display:flex;align-items:center;padding:0 60px;opacity:0;font:600 ${tall ? 88 : 92}px/1.1 "Shantell";font-variation-settings:"INFM" 85,"BNCE" 0;text-wrap:balance}
#answer{position:relative;height:${tall ? 290 : 220}px;margin-top:34px;background:#fff;border:6px solid #2443c9;border-radius:46px;opacity:0}
.typed{position:absolute;inset:0;padding:34px 46px;font-size:${tall ? 58 : 56}px;line-height:1.3}
.c{opacity:0;white-space:pre-wrap}
#dots{display:flex;align-items:center;gap:16px;margin-top:28px;height:64px;font-size:42px;font-weight:650;opacity:0}
#dots b{width:58px;height:58px;border-radius:50%;border:5px dashed #97a08b;display:grid;place-items:center}
#dots b:nth-child(-n+2){border:5px solid #23803f}
#dots span{margin-left:14px}
.tick{width:44px;height:44px;color:#23803f;overflow:visible}
path[pathLength]{fill:none;stroke:currentColor;stroke-width:3.4;stroke-linecap:round;stroke-linejoin:round;stroke-dasharray:1.02 3;stroke-dashoffset:1.2;opacity:0}
h2{font-size:${tall ? 104 : 100}px;font-weight:750;line-height:1.04;letter-spacing:-0.03em;text-wrap:balance}
#punch{position:absolute;opacity:0;${tall ? "left:80px;right:80px;bottom:90px" : "left:130px;right:130px;bottom:80px"}}
.work{margin-top:${tall ? 130 : 60}px;background:#fff;border:7px solid #1b2330;border-radius:52px;padding:50px 60px 40px;${tall ? "" : "width:1500px"}}
.row{display:flex;align-items:center;gap:40px;height:${tall ? 190 : 158}px;font-size:${tall ? 84 : 92}px}
.row>i{position:relative;width:80px;height:80px;flex:none}
.row .tick{width:80px;height:80px}
.over{position:absolute;inset:0}
.ring{width:80px;height:80px;color:#c93a26;position:absolute;inset:0}
.swap{position:relative;flex:1;height:120px}
.swap>div{position:absolute;left:0;top:0;white-space:nowrap;opacity:0}
#note{height:${tall ? 150 : 80}px;color:#c93a26;font-size:52px;font-weight:600;padding-left:${tall ? 0 : 120}px;opacity:0}
#end{display:flex;align-items:center;gap:36px;margin-top:${tall ? 160 : 90}px;font-size:${tall ? 58 : 66}px;line-height:1.2}
#end>i{width:92px;height:92px;flex:none;border:6px solid #1b2330;border-radius:22px;background:#fff;display:grid;place-items:center}
#end .tick{width:74px;height:74px}
#endtext{position:relative}
#strike{position:absolute;left:0;right:0;top:52%;height:6px;background:#5a6474;${tall ? "display:none" : ""}}
.cal{position:relative;margin-top:${tall ? 260 : 150}px;height:260px}
#rail{position:absolute;left:0;right:0;top:60px;height:9px;border-radius:9px;background:#1b2330}
.day{position:absolute;top:0;width:130px;text-align:left;font-size:44px;color:#5a6474}
${tall ? ".day{font-size:36px}.day.d1{left:13% !important}" : ""}
.day i{display:block;width:16px;height:130px;border-radius:9px;background:#2443c9;margin-bottom:14px}
#exam{position:absolute;right:0;top:0;text-align:right;font-size:44px;font-weight:750;color:#c93a26;opacity:0}
#exam svg{display:block;width:130px;height:130px;margin-bottom:10px;stroke:currentColor;stroke-width:4;stroke-linecap:round}
.trio{position:absolute;${tall ? "inset:330px 80px 60px;display:grid;grid-template-rows:repeat(3,1fr)" : "left:110px;right:110px;bottom:60px;display:grid;grid-template-columns:repeat(3,1fr);gap:20px"}}
figure{${tall ? "display:flex;align-items:center;gap:40px" : "text-align:center"}}
figure .who{${tall ? "width:430px;flex:none" : "width:500px;margin:0 auto"}}
figcaption{font-size:${tall ? 66 : 68}px;font-weight:750;letter-spacing:-0.02em;opacity:0}
#s4 .listener{--ls:#fff}
#teen .listener{--ls:#ff9f7a}#prof .listener{--ls:#9fd3ae}
#s5{display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center}
#last{width:${tall ? 520 : 430}px}
h1{font-size:${tall ? 176 : 200}px;font-weight:780;letter-spacing:-0.045em;line-height:1;margin-top:20px}
#s5 p{font-size:${tall ? 66 : 72}px;margin-top:26px;color:#5a6474}
`;

const listenerCss = readFileSync("../src/styles/listener.css", "utf8");
for (const tall of [false, true]) {
  const dir = `out/${tall ? "tall" : "wide"}`;
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(`${dir}/assets`, { recursive: true });
  cpSync("node_modules/@fontsource-variable/atkinson-hyperlegible-next/files/atkinson-hyperlegible-next-latin-wght-normal.woff2", `${dir}/assets/atkinson.woff2`);
  cpSync("node_modules/@fontsource-variable/shantell-sans/files/shantell-sans-latin-full-normal.woff2", `${dir}/assets/shantell.woff2`);
  cpSync("node_modules/gsap/dist/gsap.min.js", `${dir}/assets/gsap.min.js`);
  cpSync("node_modules/katex/dist/fonts", `${dir}/assets/fonts`, { recursive: true });
  const katexCss = readFileSync("node_modules/katex/dist/katex.min.css", "utf8").replaceAll("url(fonts/", "url(assets/fonts/");
  writeFileSync(
    `${dir}/index.html`,
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Pedagogue</title><style>${katexCss}</style><style>${listenerCss}</style><style>${css(tall)}</style><script src="assets/gsap.min.js"></script></head><body>
<div id="root" data-composition-id="main" data-start="0" data-duration="${DUR}" data-width="${tall ? 1080 : 1920}" data-height="${tall ? 1920 : 1080}">${body}</div>
<script>window.__timelines=window.__timelines||{};const tl=gsap.timeline({paused:true});
${tl.join("\n").replace("__LIFT__", tall ? "190" : "130")}
window.__timelines["main"]=tl;</script></body></html>`,
  );
}
console.log(`${tl.length} timeline steps, ${DUR}s`);
