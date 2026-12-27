import { useRef, useState, type PointerEvent } from "react";

type Props = { className?: string };

export default function PeraiaMascot({ className = "" }: Props) {
  const pointer = useRef({ x: 0, y: 0, active: false });
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);

  function beginDrag(event: PointerEvent<HTMLDivElement>) {
    pointer.current = { x: event.clientX - offset.x, y: event.clientY - offset.y, active: true };
    event.currentTarget.setPointerCapture(event.pointerId);
    setDragging(true);
  }

  function moveDrag(event: React.PointerEvent<HTMLDivElement>) {
    if (!pointer.current.active) return;
    setOffset({
      x: Math.max(-16, Math.min(16, event.clientX - pointer.current.x)),
      y: Math.max(-10, Math.min(10, event.clientY - pointer.current.y)),
    });
  }

  function endDrag() {
    pointer.current.active = false;
    setDragging(false);
    setOffset({ x: 0, y: 0 });
  }

  return (
    <div
      className={`peraia-mascot ${className} ${dragging ? "is-dragging" : ""}`}
      role="img"
      aria-label="Peraia, your AI companion. You can gently move the mascot."
      onPointerDown={beginDrag}
      onPointerMove={moveDrag}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      style={{ transform: `translate3d(${offset.x}px,${offset.y}px,0) rotate(${offset.x * 0.08}deg)` }}
    >
      <img
        src="/assets/peraia-companion.webp"
        alt=""
        draggable={false}
        decoding="async"
      />
    </div>
  );
}
