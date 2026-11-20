// Spec: cartridge-format, task 1.8. Requirements 5.5, 5.6, 5.7 (design C10 "qr-canvas.tsx").
// Draws the link as a QR code, black on white whatever the haunted palette. Nothing leaves the device.
// A draw that throws, or has no room for 2 pixel cells, hides only the QR and tells the parent.
import qrcode from "qrcode-generator";
import { useLayoutEffect, useRef, useState } from "react";
import { QR_QUIET_MODULES, qrPlan } from "./qr-plan";

const QR_BOX_MAX_CSS_PX = 300;

interface QrCanvasProps {
  readonly link: string;
  readonly onFailed: () => void;
}

export function QrCanvas({ link, onFailed }: QrCanvasProps) {
  const boxRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [failed, setFailed] = useState(false);

  useLayoutEffect(() => {
    const box = boxRef.current;
    const canvas = canvasRef.current;
    if (!box || !canvas) return;
    const fail = () => {
      setFailed(true);
      onFailed();
    };
    try {
      const qr = qrcode(0, "L");
      qr.addData(link);
      qr.make();
      const available = Math.min(QR_BOX_MAX_CSS_PX, box.clientWidth);
      const plan = qrPlan(qr.getModuleCount(), available, window.devicePixelRatio || 1);
      const ctx = canvas.getContext("2d");
      if (plan === null || ctx === null) {
        fail();
        return;
      }
      canvas.width = plan.canvasDevicePx;
      canvas.height = plan.canvasDevicePx;
      canvas.style.width = `${plan.cssPx}px`;
      canvas.style.height = `${plan.cssPx}px`;
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, plan.canvasDevicePx, plan.canvasDevicePx);
      ctx.save();
      const margin = QR_QUIET_MODULES * plan.cellDevicePx;
      ctx.translate(margin, margin);
      qr.renderTo2dContext(ctx, plan.cellDevicePx);
      ctx.restore();
    } catch {
      fail();
    }
  }, [link, onFailed]);

  return (
    <div ref={boxRef} className="qr-box">
      <canvas
        ref={canvasRef}
        className="qr"
        hidden={failed}
        role="img"
        aria-label="QR code of the link"
      />
    </div>
  );
}
