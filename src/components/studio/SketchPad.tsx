"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "../ui";

const W = 900;
const H = 520;
type Stroke = [number, number][];

/** A small drawing surface: one pen, undo, clear. Exports a compact image on white. */
export default function SketchPad({ onChange }: { onChange: (dataUrl: string | null) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const strokes = useRef<Stroke[]>([]);
  const current = useRef<Stroke | null>(null);
  const [count, setCount] = useState(0);

  const paint = () => {
    const ctx = canvas.current?.getContext("2d");
    if (!ctx) return;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = ctx.fillStyle = "#1b2330";
    ctx.lineWidth = 4;
    ctx.lineCap = ctx.lineJoin = "round";
    for (const s of current.current ? [...strokes.current, current.current] : strokes.current) {
      ctx.beginPath();
      if (s.length === 1) {
        ctx.arc(s[0][0], s[0][1], 2.5, 0, Math.PI * 2);
        ctx.fill();
        continue;
      }
      ctx.moveTo(...s[0]);
      for (let i = 1; i < s.length - 1; i++) ctx.quadraticCurveTo(s[i][0], s[i][1], (s[i][0] + s[i + 1][0]) / 2, (s[i][1] + s[i + 1][1]) / 2);
      ctx.lineTo(...s[s.length - 1]);
      ctx.stroke();
    }
  };
  useEffect(paint, []);

  const at = (e: React.PointerEvent): [number, number] => {
    const r = canvas.current!.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * W, ((e.clientY - r.top) / r.height) * H];
  };
  const commit = () => {
    paint();
    setCount(strokes.current.length);
    onChange(strokes.current.length ? canvas.current!.toDataURL("image/jpeg", 0.72) : null);
  };
  const end = () => {
    if (!current.current) return;
    strokes.current.push(current.current);
    current.current = null;
    commit();
  };

  return (
    <div>
      <canvas
        ref={canvas}
        width={W}
        height={H}
        role="img"
        aria-label="Drawing area. Draw with a mouse, finger or stylus."
        className="aspect-[900/520] w-full cursor-crosshair touch-none rounded-xl border-2 border-ink/80 bg-white"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          current.current = [at(e)];
          paint();
        }}
        onPointerMove={(e) => {
          if (!current.current) return;
          current.current.push(at(e));
          paint();
        }}
        onPointerUp={end}
        onPointerCancel={end}
      />
      <div className="flex">
        <Button kind="plain" disabled={!count} onClick={() => (strokes.current.pop(), commit())}>
          Undo
        </Button>
        <Button kind="plain" disabled={!count} onClick={() => ((strokes.current = []), commit())}>
          Clear
        </Button>
      </div>
    </div>
  );
}
