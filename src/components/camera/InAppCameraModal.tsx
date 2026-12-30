"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Camera, Loader2, SwitchCamera, X } from "lucide-react";

interface InAppCameraModalProps {
  onCapture: (file: File) => void;
  onClose: () => void;
  onFallbackNativeCamera?: () => void;
}

export function InAppCameraModal({
  onCapture,
  onClose,
  onFallbackNativeCamera,
}: InAppCameraModalProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [facingMode, setFacingMode] = useState<"user" | "environment">("user");
  const [starting, setStarting] = useState(true);
  const [capturing, setCapturing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const stopStream = useCallback(() => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
  }, []);

  useEffect(() => {
    let active = true;

    const startCamera = async () => {
      setStarting(true);
      setErrorMsg(null);
      stopStream();

      if (
        typeof navigator === "undefined" ||
        !navigator.mediaDevices?.getUserMedia
      ) {
        if (active) {
          setStarting(false);
          if (onFallbackNativeCamera) {
            onClose();
            onFallbackNativeCamera();
          } else {
            setErrorMsg("เบราว์เซอร์นี้ไม่รองรับการเปิดกล้องหน้าโดยตรง");
          }
        }
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: facingMode },
            width: { ideal: 1920 },
            height: { ideal: 1080 },
          },
          audio: false,
        });

        if (!active) {
          for (const track of stream.getTracks()) track.stop();
          return;
        }

        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
      } catch (err) {
        if (!active) return;
        console.warn("[InAppCameraModal] getUserMedia error:", err);
        if (onFallbackNativeCamera) {
          onClose();
          onFallbackNativeCamera();
          return;
        }
        setErrorMsg("ไม่สามารถเข้าถึงกล้องได้ กรุณาอนุญาตการใช้กล้อง");
      } finally {
        if (active) setStarting(false);
      }
    };

    void startCamera();

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);

    return () => {
      active = false;
      stopStream();
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [facingMode, onClose, onFallbackNativeCamera, stopStream]);

  const handleCapture = async () => {
    const video = videoRef.current;
    if (!video || capturing || video.videoWidth === 0 || video.videoHeight === 0) {
      return;
    }

    setCapturing(true);
    try {
      const canvas = document.createElement("canvas");
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Canvas unavailable");

      // Draw directly without mirroring so text and captured image are never backwards
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((b) => resolve(b), "image/jpeg", 0.94)
      );
      if (!blob) throw new Error("Failed to capture photo");

      const file = new File([blob], `camera-${Date.now()}.jpg`, {
        type: "image/jpeg",
        lastModified: Date.now(),
      });
      stopStream();
      onCapture(file);
    } finally {
      setCapturing(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black flex flex-col select-none">
      {/* Top Bar */}
      <div className="shrink-0 flex items-center justify-between px-4 py-3 bg-black/70 backdrop-blur-md border-b border-white/10">
        <button
          type="button"
          onClick={onClose}
          aria-label="ปิดกล้อง"
          className="p-2 rounded-full text-slate-200 hover:text-white hover:bg-white/10 transition"
        >
          <X className="w-5 h-5" />
        </button>

        <span className="font-mono text-xs text-emerald-300">
          {facingMode === "user" ? "กล้องหน้า" : "กล้องหลัง"}
        </span>

        <button
          type="button"
          disabled={starting}
          onClick={() =>
            setFacingMode((m) => (m === "user" ? "environment" : "user"))
          }
          aria-label="สลับกล้อง"
          title="สลับกล้องหน้า/หลัง"
          className="p-2 rounded-full text-slate-200 hover:text-emerald-300 hover:bg-white/10 disabled:opacity-40 transition"
        >
          <SwitchCamera className="w-5 h-5" />
        </button>
      </div>

      {/* Live Video Preview (mirror front preview naturally, capture un-mirrored) */}
      <div className="relative flex-1 min-h-0 flex items-center justify-center bg-black overflow-hidden">
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          className={`w-full h-full object-contain ${
            facingMode === "user" ? "-scale-x-100" : ""
          }`}
        />

        {starting && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/60">
            <div className="inline-flex items-center gap-2 rounded-full bg-black/80 ring-1 ring-white/15 px-4 py-2 text-xs text-slate-200">
              <Loader2 className="w-4 h-4 animate-spin text-emerald-400" />
              <span>กำลังเปิดกล้อง...</span>
            </div>
          </div>
        )}

        {errorMsg && (
          <div className="absolute inset-0 flex items-center justify-center p-6 bg-black/85">
            <div className="max-w-xs w-full rounded-2xl bg-[#0d1422] ring-1 ring-white/15 p-5 text-center space-y-4">
              <p className="text-xs text-rose-300">{errorMsg}</p>
              <button
                type="button"
                onClick={onClose}
                className="w-full rounded-xl bg-emerald-500 text-slate-950 font-semibold py-2.5 text-xs"
              >
                ปิด
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Shutter Bar */}
      <div className="shrink-0 flex items-center justify-center py-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))] bg-black/80 border-t border-white/10">
        <button
          type="button"
          disabled={starting || capturing || Boolean(errorMsg)}
          onClick={() => void handleCapture()}
          aria-label="กดถ่ายรูป"
          className="w-18 h-18 rounded-full bg-white hover:bg-emerald-100 active:scale-95 disabled:opacity-40 ring-4 ring-emerald-400/70 flex items-center justify-center text-slate-950 shadow-xl transition"
        >
          {capturing ? (
            <Loader2 className="w-7 h-7 animate-spin" />
          ) : (
            <Camera className="w-7 h-7" />
          )}
        </button>
      </div>
    </div>
  );
}
