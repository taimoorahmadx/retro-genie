// The QR drawing plan (design C10). Pure arithmetic, so the canvas code only draws what it is told.
// Cells are whole device pixels, so the code stays sharp on any phone density.
// Spec: cartridge-format, task 1.7. Requirements 5.5, 5.6, 5.7.

// Blank modules around the code. The QR standard asks for four.
export const QR_QUIET_MODULES = 4;

// Below this a cell is too small to scan, so the QR is hidden and the link text stays.
export const QR_MIN_CELL_DEVICE_PX = 2;

export interface QrPlan {
  readonly cellDevicePx: number;
  readonly canvasDevicePx: number;
  readonly cssPx: number;
}

export function qrPlan(
  moduleCount: number,
  availableCssPx: number,
  devicePixelRatio: number,
): QrPlan | null {
  const cells = moduleCount + 2 * QR_QUIET_MODULES;
  const cellDevicePx = Math.floor((availableCssPx * devicePixelRatio) / cells);
  if (cellDevicePx < QR_MIN_CELL_DEVICE_PX) return null;
  const canvasDevicePx = cells * cellDevicePx;
  return { cellDevicePx, canvasDevicePx, cssPx: canvasDevicePx / devicePixelRatio };
}
