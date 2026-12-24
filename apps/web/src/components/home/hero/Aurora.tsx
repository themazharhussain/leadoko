/**
 * A slowly drifting violet and pink glow, for behind the hero and the closing band. Two soft gradients that only
 * ever move with transform, so it stays smooth. Still with reduced motion (the global rule stops the animation).
 */
export default function Aurora() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
      <div className="absolute -top-1/3 -left-1/4 size-[780px] animate-aurora will-change-transform bg-[radial-gradient(circle,rgb(91_61_245/0.55),transparent_65%)]" />
      <div className="absolute -top-1/4 -right-1/4 size-[720px] animate-aurora-slow will-change-transform bg-[radial-gradient(circle,rgb(217_70_239/0.32),transparent_65%)]" />
      <div className="absolute inset-0 opacity-[0.35] [background-image:radial-gradient(rgb(255_255_255/0.5)_1px,transparent_1px)] [background-size:28px_28px] [mask-image:linear-gradient(180deg,black,transparent_75%)]" />
    </div>
  );
}
