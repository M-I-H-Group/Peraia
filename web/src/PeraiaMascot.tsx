import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";

type Props = { className?: string; expression?: "normal" | "open" | "shy" | "half" | "wink" };

export default function PeraiaMascot({ className = "", expression }: Props) {
  const pointer = useRef({ x: 0, y: 0, active: false });
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const [face, setFace] = useState<Props["expression"]>(expression || "normal");

  useEffect(() => {
    if (expression) { setFace(expression); return; }
    let reset: number | undefined;
    const setExpression = (value: Props["expression"], duration = 0) => {
      setFace(value || "normal");
      if (reset) window.clearTimeout(reset);
      if (duration) reset = window.setTimeout(() => setFace("normal"), duration);
    };
    const focusIn = (event: FocusEvent) => {
      const target = event.target as HTMLInputElement | HTMLTextAreaElement | null;
      if (!target || !target.matches("input,textarea")) return;
      setExpression(target instanceof HTMLInputElement && target.type === "password" ? "shy" : "open");
    };
    const focusOut = () => {
      if (reset) window.clearTimeout(reset);
      reset = window.setTimeout(() => setFace("normal"), 180);
    };
    const click = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest("[data-mascot-wink],.ref-chips button,.ref-style-option")) setExpression("wink", 850);
    };
    const move = (event: globalThis.PointerEvent) => {
      const x = (event.clientX / Math.max(window.innerWidth, 1) - .5) * 12;
      const y = (event.clientY / Math.max(window.innerHeight, 1) - .5) * 9;
      document.documentElement.style.setProperty("--peraia-eye-x", x.toFixed(1) + "px");
      document.documentElement.style.setProperty("--peraia-eye-y", y.toFixed(1) + "px");
    };
    document.addEventListener("focusin", focusIn);
    document.addEventListener("focusout", focusOut);
    document.addEventListener("click", click);
    window.addEventListener("pointermove", move);
    return () => {
      document.removeEventListener("focusin", focusIn);
      document.removeEventListener("focusout", focusOut);
      document.removeEventListener("click", click);
      window.removeEventListener("pointermove", move);
      if (reset) window.clearTimeout(reset);
    };
  }, [expression]);

  function beginDrag(event: ReactPointerEvent<HTMLDivElement>) {
    pointer.current = { x: event.clientX - offset.x, y: event.clientY - offset.y, active: true };
    event.currentTarget.setPointerCapture(event.pointerId);
    setDragging(true);
  }
  function moveDrag(event: ReactPointerEvent<HTMLDivElement>) {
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
      className={"peraia-mascot " + className + (dragging ? " is-dragging" : "")}
      data-e={face || "normal"}
      role="img"
      aria-label="Peraia, your AI companion. You can gently move the mascot."
      onPointerDown={beginDrag}
      onPointerMove={moveDrag}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      style={{ transform: "translate3d(" + offset.x + "px," + offset.y + "px,0) rotate(" + (offset.x * 0.08) + "deg)" }}
    >
      <img className="peraia-mascot-body" src="/assets/peraia-companion.webp" alt="" draggable={false} decoding="async" />
      <img className="peraia-mascot-eyes" src="/assets/peraia-eyes.svg" alt="" draggable={false} decoding="async" />
    </div>
  );
}
