"use client";
import { useRef, useState, type PointerEvent } from "react";
import { Undo2 } from "lucide-react";
import type { Lines } from "../services/marks";
import styles from "./drawing.module.css";

function point(event: PointerEvent<SVGSVGElement>): [number, number] {
  const box = event.currentTarget.getBoundingClientRect();
  const unit = (n: number) => Math.max(0, Math.min(1, n));
  return [
    Math.round(unit((event.clientX - box.left) / box.width) * 400),
    Math.round(unit((event.clientY - box.top) / box.height) * 200),
  ];
}

export function Drawing({
  lines,
  change,
}: {
  lines: Lines;
  change: (value: Lines) => void;
}) {
  const [active, setActive] = useState<Lines[number]>([]);
  const pointer = useRef<number | null>(null);
  const total = lines.reduce((n, line) => n + line.length, 0);
  const full = lines.length >= 100 || total >= 5000;
  function finish(event: PointerEvent<SVGSVGElement>) {
    if (pointer.current !== event.pointerId) return;
    pointer.current = null;
    if (active.length) change([...lines, active]);
    setActive([]);
  }
  return (
    <div className={styles.pad}>
      <svg
        viewBox="0 0 400 200"
        aria-label="Dibujo a mano alzada"
        role="img"
        onPointerDown={(e) => {
          if (full || e.button !== 0 || pointer.current !== null) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          pointer.current = e.pointerId;
          setActive([point(e)]);
        }}
        onPointerMove={(e) => {
          if (e.pointerId !== pointer.current) return;
          const next = point(e);
          setActive((line) => {
            const prev = line.at(-1);
            if (
              total + line.length >= 5000 ||
              (prev && Math.hypot(next[0] - prev[0], next[1] - prev[1]) < 1.6)
            )
              return line;
            return [...line, next];
          });
        }}
        onPointerUp={finish}
        onPointerCancel={finish}
        onLostPointerCapture={finish}
      >
        {[...lines, active].map((line, i) =>
          line.length === 1 ? (
            <circle
              key={i}
              cx={line[0][0]}
              cy={line[0][1]}
              r="1.4"
              fill="currentColor"
            />
          ) : (
            <polyline
              key={i}
              points={line.join(" ")}
              fill="none"
              stroke="currentColor"
              strokeWidth={2.5}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ),
        )}
      </svg>
      <button
        type="button"
        disabled={!lines.length}
        onClick={() => change(lines.slice(0, -1))}
      >
        <Undo2 size={16} /> Deshacer trazo
      </button>
      {full && <small>Límite de dibujo alcanzado.</small>}
    </div>
  );
}
