"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";
import {
  Camera,
  Check,
  Copy,
  Download,
  Images,
  QrCode,
  X,
} from "lucide-react";

type QrTargetMode = "upload" | "home";

interface QuickQrModalProps {
  onClose: () => void;
}

export function QuickQrModal({ onClose }: QuickQrModalProps) {
  const [mode, setMode] = useState<QrTargetMode>("upload");
  const [qrDataUrl, setQrDataUrl] = useState<string>("");
  const [copied, setCopied] = useState(false);

  const graduateName =
    process.env.NEXT_PUBLIC_GRADUATE_NAME || "CS Graduate";
  const origin =
    typeof window !== "undefined" ? window.location.origin : "";

  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [onClose]);

  const targetUrl = origin
    ? mode === "upload"
      ? `${origin}/upload`
      : `${origin}/`
    : "";

  useEffect(() => {
    if (!targetUrl) return;
    let cancelled = false;

    QRCode.toDataURL(targetUrl, {
      width: 512,
      margin: 2,
      errorCorrectionLevel: "M",
      color: {
        dark: "#090d16",
        light: "#ffffff",
      },
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch((err) => {
        console.error("[QuickQrModal] QR generation failed:", err);
      });

    return () => {
      cancelled = true;
    };
  }, [targetUrl]);

  const handleCopyLink = async () => {
    if (!targetUrl) return;
    try {
      await navigator.clipboard.writeText(targetUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback ignored if clipboard permission is unavailable
    }
  };

  const handleDownloadQr = () => {
    if (!qrDataUrl) return;
    const a = document.createElement("a");
    a.href = qrDataUrl;
    a.download =
      mode === "upload" ? "gradbook-qr-upload.png" : "gradbook-qr-gallery.png";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  return (
    <div
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="QR Code ด่วน"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm rounded-3xl ring-1 ring-white/10 border-t border-white/20 bg-[#0d1422] p-5 sm:p-6 space-y-4 shadow-[0_24px_70px_rgba(0,0,0,0.92)] animate-slide-up"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="inline-flex items-center gap-2 text-emerald-300 text-xs font-semibold">
            <QrCode className="w-4 h-4 shrink-0" />
            <span>QR Code ด่วน — {graduateName}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดหน้าต่าง QR Code"
            className="p-1.5 rounded-full text-slate-400 hover:text-white hover:bg-white/10 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mode Switcher */}
        <div className="grid grid-cols-2 gap-1.5 rounded-2xl bg-[#090d16] p-1 border border-white/5">
          <button
            type="button"
            onClick={() => setMode("upload")}
            className={`inline-flex items-center justify-center gap-1.5 rounded-xl py-2 px-2.5 text-xs font-medium transition ${
              mode === "upload"
                ? "bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-400/40"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            <Camera className="w-3.5 h-3.5 shrink-0" />
            <span>ถ่ายรูป / อวยพร</span>
          </button>
          <button
            type="button"
            onClick={() => setMode("home")}
            className={`inline-flex items-center justify-center gap-1.5 rounded-xl py-2 px-2.5 text-xs font-medium transition ${
              mode === "home"
                ? "bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-400/40"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            <Images className="w-3.5 h-3.5 shrink-0" />
            <span>ดูแกลเลอรี</span>
          </button>
        </div>

        {/* High-contrast QR Display */}
        <div className="flex flex-col items-center gap-3 rounded-2xl bg-white p-4 sm:p-5 shadow-inner">
          {qrDataUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={qrDataUrl}
              alt={`QR Code สำหรับ ${mode === "upload" ? "ถ่ายรูปและส่งคำอวยพร" : "เปิดดูแกลเลอรี"}`}
              className="w-52 h-52 sm:w-56 sm:h-56 object-contain select-none"
            />
          ) : (
            <div className="w-52 h-52 sm:w-56 sm:h-56 rounded-xl bg-slate-100 animate-pulse" />
          )}
          <div className="text-center space-y-0.5">
            <p className="text-xs font-bold text-slate-900">
              {mode === "upload"
                ? "สแกนเพื่อถ่ายรูปและเขียนคำอวยพร"
                : "สแกนเพื่อเปิดดูบอร์ดความทรงจำ"}
            </p>
            <p className="text-[11px] text-slate-500">
              เปิดกล้องมือถือสแกนได้เลย ไม่ต้องติดตั้งแอป
            </p>
          </div>
        </div>

        {/* URL & Actions */}
        <div className="space-y-2.5">
          {targetUrl && (
            <div className="rounded-xl border border-white/10 bg-[#090d16] px-3 py-2 font-mono text-[11px] text-slate-300 truncate select-all">
              {targetUrl}
            </div>
          )}

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => void handleCopyLink()}
              disabled={!targetUrl}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] hover:bg-white/[0.08] py-2.5 px-3 text-xs font-medium text-slate-200 transition disabled:opacity-50"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                  <span className="text-emerald-300">คัดลอกแล้ว</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>คัดลอกลิงก์</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleDownloadQr}
              disabled={!qrDataUrl}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-400 hover:from-emerald-400 hover:to-teal-300 py-2.5 px-3 text-xs font-bold text-slate-950 transition disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" />
              <span>บันทึก QR</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
