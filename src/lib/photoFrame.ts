export type PhotoFrameId =
  | "none"
  | "terminal"
  | "polaroid"
  | "film"
  | "stamp";

export interface PhotoFrameOption {
  id: PhotoFrameId;
  label: string;
  badge?: string;
}

export const PHOTO_FRAME_OPTIONS: PhotoFrameOption[] = [
  { id: "none", label: "ไม่ใส่กรอบ" },
  { id: "terminal", label: "CS Terminal", badge: ">_" },
  { id: "polaroid", label: "Polaroid" },
  { id: "film", label: "Film Strip" },
  { id: "stamp", label: "Minimal Stamp" },
];

export interface FramedCanvasLayout {
  canvasW: number;
  canvasH: number;
  imgX: number;
  imgY: number;
  imgW: number;
  imgH: number;
}

export function computeFramedCanvasLayout(
  imgW: number,
  imgH: number,
  frame: PhotoFrameId
): FramedCanvasLayout {
  const minDim = Math.max(1, Math.min(imgW, imgH));

  switch (frame) {
    case "terminal": {
      const pad = Math.round(minDim * 0.042);
      const footerH = Math.round(minDim * 0.11);
      return {
        canvasW: imgW + pad * 2,
        canvasH: imgH + pad * 2 + footerH,
        imgX: pad,
        imgY: pad,
        imgW,
        imgH,
      };
    }
    case "polaroid": {
      const pad = Math.round(minDim * 0.055);
      const bottomPad = Math.round(minDim * 0.185);
      return {
        canvasW: imgW + pad * 2,
        canvasH: imgH + pad + bottomPad,
        imgX: pad,
        imgY: pad,
        imgW,
        imgH,
      };
    }
    case "film": {
      const sidePad = Math.round(minDim * 0.022);
      const barH = Math.round(minDim * 0.115);
      return {
        canvasW: imgW + sidePad * 2,
        canvasH: imgH + barH * 2,
        imgX: sidePad,
        imgY: barH,
        imgW,
        imgH,
      };
    }
    case "stamp":
    case "none":
    default:
      return {
        canvasW: imgW,
        canvasH: imgH,
        imgX: 0,
        imgY: 0,
        imgW,
        imgH,
      };
  }
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

export function drawPhotoWithFrame(
  ctx: CanvasRenderingContext2D,
  source: CanvasImageSource,
  layout: FramedCanvasLayout,
  frame: PhotoFrameId,
  options?: {
    graduateName?: string;
    flipped?: boolean;
  }
) {
  const { canvasW, canvasH, imgX, imgY, imgW, imgH } = layout;
  const minDim = Math.max(1, Math.min(imgW, imgH));
  const graduateName = (
    options?.graduateName ||
    process.env.NEXT_PUBLIC_GRADUATE_NAME ||
    "CS Graduate"
  ).trim();
  const year = new Date().getFullYear();

  // 1. Frame Background
  if (frame === "terminal") {
    ctx.fillStyle = "#090d16";
    ctx.fillRect(0, 0, canvasW, canvasH);
  } else if (frame === "polaroid") {
    ctx.fillStyle = "#f8fafc";
    ctx.fillRect(0, 0, canvasW, canvasH);
  } else if (frame === "film") {
    ctx.fillStyle = "#07080b";
    ctx.fillRect(0, 0, canvasW, canvasH);
  }

  // 2. Draw Photo (with optional horizontal flip)
  ctx.save();
  if (options?.flipped) {
    ctx.translate(imgX + imgW, imgY);
    ctx.scale(-1, 1);
    ctx.drawImage(source, 0, 0, imgW, imgH);
  } else {
    ctx.drawImage(source, imgX, imgY, imgW, imgH);
  }
  ctx.restore();

  // 3. Frame Overlays & Typography
  if (frame === "terminal") {
    // Inner photo border
    ctx.strokeStyle = "rgba(52, 211, 153, 0.35)";
    ctx.lineWidth = Math.max(1, Math.round(minDim * 0.003));
    ctx.strokeRect(imgX, imgY, imgW, imgH);

    // Emerald corner brackets
    const inset = Math.round(imgX * 0.45);
    const arm = Math.round(minDim * 0.055);
    ctx.strokeStyle = "#34d399";
    ctx.lineWidth = Math.max(2, Math.round(minDim * 0.006));
    ctx.lineCap = "square";

    const corners: [number, number, number, number][] = [
      [inset, inset, 1, 1],
      [canvasW - inset, inset, -1, 1],
      [inset, canvasH - inset, 1, -1],
      [canvasW - inset, canvasH - inset, -1, -1],
    ];
    for (const [cx, cy, dx, dy] of corners) {
      ctx.beginPath();
      ctx.moveTo(cx, cy + dy * arm);
      ctx.lineTo(cx, cy);
      ctx.lineTo(cx + dx * arm, cy);
      ctx.stroke();
    }

    // Terminal footer text (auto-fit font size so left and right labels never overlap)
    const footerTop = imgY + imgH + imgX;
    const footerH = canvasH - footerTop;
    const leftText = `>_ git commit -m "Congrats ${year}"`;
    const rightText = graduateName;
    const gap = Math.round(minDim * 0.04);
    let fontSize = Math.max(10, Math.round(minDim * 0.03));

    ctx.font = `600 ${fontSize}px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`;
    const combinedWidth =
      ctx.measureText(leftText).width + gap + ctx.measureText(rightText).width;
    if (combinedWidth > imgW) {
      fontSize = Math.max(8, Math.floor(fontSize * (imgW / combinedWidth)));
      ctx.font = `600 ${fontSize}px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`;
    }

    ctx.textBaseline = "middle";
    const textY = footerTop + footerH * 0.44;

    ctx.fillStyle = "#34d399";
    ctx.textAlign = "left";
    ctx.fillText(leftText, imgX, textY);

    ctx.fillStyle = "#94a3b8";
    ctx.textAlign = "right";
    ctx.fillText(rightText, canvasW - imgX, textY);
  } else if (frame === "polaroid") {
    // Subtle inner border around photo
    ctx.strokeStyle = "rgba(15, 23, 42, 0.12)";
    ctx.lineWidth = Math.max(1, Math.round(minDim * 0.0025));
    ctx.strokeRect(imgX, imgY, imgW, imgH);

    const chinTop = imgY + imgH;
    const chinH = canvasH - chinTop;
    const titleSize = Math.max(14, Math.round(minDim * 0.048));
    const subSize = Math.max(10, Math.round(minDim * 0.025));

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#0f172a";
    ctx.font = `700 ${titleSize}px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
    ctx.fillText(
      `Congrats ${graduateName}!`,
      canvasW / 2,
      chinTop + chinH * 0.4
    );

    ctx.fillStyle = "#64748b";
    ctx.font = `500 ${subSize}px ui-monospace, SFMono-Regular, Menlo, monospace`;
    ctx.fillText(
      `GRADUATION GUESTBOOK • ${year}`,
      canvasW / 2,
      chinTop + chinH * 0.72
    );
  } else if (frame === "film") {
    const barH = imgY;
    const holeW = Math.max(8, Math.round(barH * 0.34));
    const holeH = Math.max(6, Math.round(barH * 0.24));
    const holeR = Math.max(2, Math.round(holeH * 0.22));
    const step = Math.round(holeW * 1.85);
    const topHoleY = Math.round(barH * 0.26);
    const botHoleY = canvasH - barH + Math.round(barH * 0.5);

    ctx.fillStyle = "#1e293b";
    for (let x = imgX; x + holeW <= canvasW - imgX; x += step) {
      drawRoundedRectPath(ctx, x, topHoleY, holeW, holeH, holeR);
      ctx.fill();
      drawRoundedRectPath(ctx, x, botHoleY, holeW, holeH, holeR);
      ctx.fill();
    }

    const fontSize = Math.max(10, Math.round(barH * 0.24));
    ctx.font = `700 ${fontSize}px ui-monospace, SFMono-Regular, Menlo, monospace`;
    ctx.fillStyle = "#fbbf24";
    ctx.textBaseline = "middle";

    const topTextY = Math.round(barH * 0.76);
    ctx.textAlign = "left";
    ctx.fillText(`GRAD-${year}  400TX`, imgX, topTextY);
    ctx.textAlign = "right";
    ctx.fillText(`${graduateName.toUpperCase()}`, canvasW - imgX, topTextY);

    const botTextY = canvasH - barH + Math.round(barH * 0.25);
    ctx.textAlign = "left";
    ctx.fillText("FRAME 01A", imgX, botTextY);
    ctx.textAlign = "right";
    ctx.fillText("35MM MEMORIES", canvasW - imgX, botTextY);
  } else if (frame === "stamp") {
    const margin = Math.round(minDim * 0.032);
    const fontSize = Math.max(12, Math.round(minDim * 0.034));
    const iconSize = Math.round(fontSize * 1.15);
    const iconGap = Math.round(fontSize * 0.45);
    const label = `${graduateName} '${String(year).slice(-2)}`;

    ctx.font = `600 ${fontSize}px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
    const textMetrics = ctx.measureText(label);
    const padX = Math.round(fontSize * 0.8);
    const pillH = Math.round(fontSize * 1.95);
    const pillW = Math.round(padX * 2 + iconSize + iconGap + textMetrics.width);
    // Place at top-left so it never collides with bottom-right message pill or top-right album badge
    const pillX = margin;
    const pillY = margin;

    drawRoundedRectPath(ctx, pillX, pillY, pillW, pillH, pillH / 2);
    ctx.fillStyle = "rgba(9, 13, 22, 0.68)";
    ctx.fill();
    ctx.strokeStyle = "rgba(52, 211, 153, 0.65)";
    ctx.lineWidth = Math.max(1, Math.round(minDim * 0.003));
    ctx.stroke();

    // Draw Lucide GraduationCap vector icon (24x24 viewBox)
    const iconX = pillX + padX;
    const iconY = pillY + (pillH - iconSize) / 2;
    const scale = iconSize / 24;
    ctx.save();
    ctx.translate(iconX, iconY);
    ctx.scale(scale, scale);
    ctx.strokeStyle = "#34d399";
    ctx.lineWidth = 2;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    const capPaths = [
      "M21.42 10.922a1 1 0 0 0-.019-1.838L12.83 5.18a2 2 0 0 0-1.66 0L2.6 9.08a1 1 0 0 0 0 1.832l8.57 3.908a2 2 0 0 0 1.66 0z",
      "M22 10v6",
      "M6 12.5V16a6 3 0 0 0 12 0v-3.5",
    ];
    for (const d of capPaths) {
      ctx.stroke(new Path2D(d));
    }
    ctx.restore();

    ctx.fillStyle = "#ecfdf5";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(
      label,
      iconX + iconSize + iconGap,
      pillY + pillH / 2 + 1
    );
  }
}
