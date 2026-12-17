"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Camera,
  ImagePlus,
  Download,
  Send,
  Loader2,
  CheckCircle2,
  AlertCircle,
  WifiOff,
  RotateCcw,
} from "lucide-react";
import {
  DualProcessedImages,
  formatBytes,
  processDualImage,
} from "@/lib/imageProcessor";
import {
  getClientFingerprint,
  getRemainingCooldownSeconds,
  recordUploadTimestamp,
} from "@/lib/clientFingerprint";
import { executeTwoStageUpload } from "@/lib/uploadPipeline";
import { GuestbookEntry, RELATION_TAGS } from "@/types/database";
import { CongratsPopupTemplate } from "./CongratsPopupTemplate";

export function PhotoUploader() {
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);

  const [rawFile, setRawFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string>("");
  const [processed, setProcessed] = useState<DualProcessedImages | null>(null);
  const [compressing, setCompressing] = useState(false);
  const [savedLocally, setSavedLocally] = useState(false);

  const [guestName, setGuestName] = useState("");
  const [relationTag, setRelationTag] = useState<string>("CS Friend");
  const [message, setMessage] = useState("");

  const [uploading, setUploading] = useState(false);
  const [stage1Progress, setStage1Progress] = useState(0);
  const [stage2Progress, setStage2Progress] = useState(0);
  const [stage2Done, setStage2Done] = useState(false);
  const [statusText, setStatusText] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [cooldownSec, setCooldownSec] = useState(0);

  const [publishedEntry, setPublishedEntry] = useState<GuestbookEntry | null>(
    null
  );
  const [queuedOfflineNotice, setQueuedOfflineNotice] = useState(false);

  useEffect(() => {
    const initTimer = setTimeout(() => {
      setCooldownSec(getRemainingCooldownSeconds());
    }, 0);
    const timer = setInterval(() => {
      setCooldownSec(getRemainingCooldownSeconds());
    }, 1000);
    return () => {
      clearTimeout(initTimer);
      clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const handleFileSelected = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setErrorMsg(null);
    setSavedLocally(false);
    setQueuedOfflineNotice(false);
    if (previewUrl) URL.revokeObjectURL(previewUrl);

    const objUrl = URL.createObjectURL(file);
    setPreviewUrl(objUrl);
    setRawFile(file);
    setProcessed(null);
    setCompressing(true);

    try {
      const dual = await processDualImage(file);
      setProcessed(dual);
    } catch (err) {
      console.error("[PhotoUploader] compression error:", err);
      setErrorMsg("ไม่สามารถประมวลผลรูปภาพได้ กรุณาลองใหม่อีกครั้ง");
    } finally {
      setCompressing(false);
      e.target.value = "";
    }
  };

  const handleSaveOriginalLocally = () => {
    if (!rawFile || !previewUrl) return;
    const link = document.createElement("a");
    link.href = previewUrl;
    const ext = rawFile.name.split(".").pop() || "jpg";
    link.download = `grad-congrats-${Date.now()}.${ext}`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setSavedLocally(true);
  };

  const resetForm = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setRawFile(null);
    setPreviewUrl("");
    setProcessed(null);
    setSavedLocally(false);
    setPublishedEntry(null);
    setQueuedOfflineNotice(false);
    setStage1Progress(0);
    setStage2Progress(0);
    setStage2Done(false);
    setStatusText("");
    setErrorMsg(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!processed) {
      setErrorMsg("กรุณาถ่ายรูปหรือเลือกรูปภาพก่อนอัปโหลด");
      return;
    }

    if (!guestName.trim()) {
      setErrorMsg("กรุณาใส่ชื่อหรือชื่อเล่นของคุณ");
      return;
    }

    const remaining = getRemainingCooldownSeconds();
    if (remaining > 0) {
      setErrorMsg(`กรุณารอสักครู่ (${remaining} วินาที) ก่อนอัปโหลดรูปถัดไป`);
      return;
    }

    setUploading(true);
    setStage1Progress(5);
    setStage2Progress(0);
    setStage2Done(false);
    setStatusText("กำลังเตรียมอัปโหลด...");

    try {
      const result = await executeTwoStageUpload(
        {
          guestName: guestName.trim(),
          relationTag,
          message: message.trim() || null,
          thumbBlob: processed.thumbnail,
          thumbType: processed.thumbnail.type || "image/webp",
          originalBlob: processed.original,
          originalType: processed.original.type || "image/jpeg",
          clientFingerprint: getClientFingerprint(),
        },
        {
          onStage1Progress: (pct) => setStage1Progress(pct),
          onStage1Complete: (entry) => {
            recordUploadTimestamp();
            setCooldownSec(30);
            setPublishedEntry(entry);
          },
          onStage2Progress: (pct) => setStage2Progress(pct),
          onStage2Complete: (originalUrl) => {
            setStage2Done(true);
            setPublishedEntry((prev) =>
              prev ? { ...prev, original_image_url: originalUrl } : prev
            );
          },
          onStatusText: (txt) => setStatusText(txt),
        }
      );

      if (result.queuedOffline) {
        recordUploadTimestamp();
        setCooldownSec(30);
        setQueuedOfflineNotice(true);
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "เกิดข้อผิดพลาดในการอัปโหลด กรุณาลองใหม่"
      );
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="max-w-lg mx-auto px-4 py-6 space-y-5">
      {/* Hidden native inputs */}
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={handleFileSelected}
        className="hidden"
      />
      <input
        ref={galleryInputRef}
        type="file"
        accept="image/*"
        onChange={handleFileSelected}
        className="hidden"
      />

      {!rawFile ? (
        <div className="rounded-2xl border border-dashed border-emerald-500/40 bg-[#0f1624] p-6 text-center space-y-5">
          <div className="w-16 h-16 mx-auto rounded-2xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
            <Camera className="w-8 h-8" />
          </div>

          <div className="space-y-1.5">
            <p className="font-mono text-xs text-emerald-400">
              &gt; camera.capture(full_sensor_res)
            </p>
            <h2 className="text-lg font-bold text-slate-100">
              ถ่ายรูปหรือเลือกรูปมาร่วมยินดี
            </h2>
            <p className="text-xs text-slate-400">
              ระบบจะย่อไฟล์อัตโนมัติให้ส่งไวแม้เน็ตช้า และตามอัปโหลดไฟล์ HD
              ให้ภายหลัง
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <button
              type="button"
              onClick={() => cameraInputRef.current?.click()}
              className="flex items-center justify-center gap-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 active:scale-95 text-slate-950 font-semibold py-3.5 px-4 text-sm transition shadow-lg shadow-emerald-500/20"
            >
              <Camera className="w-4 h-4" />
              เปิดกล้องถ่ายรูป
            </button>

            <button
              type="button"
              onClick={() => galleryInputRef.current?.click()}
              className="flex items-center justify-center gap-2 rounded-xl border border-slate-700 hover:border-slate-500 bg-slate-900 text-slate-100 font-medium py-3.5 px-4 text-sm transition"
            >
              <ImagePlus className="w-4 h-4 text-cyan-400" />
              เลือกจากอัลบั้ม
            </button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Preview Card */}
          <div className="rounded-2xl border border-slate-800 bg-[#0f1624] overflow-hidden">
            <div className="relative bg-black aspect-[4/3]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={previewUrl}
                alt="Preview"
                className="w-full h-full object-contain"
              />
              <button
                type="button"
                onClick={resetForm}
                disabled={uploading}
                className="absolute top-3 right-3 flex items-center gap-1 rounded-lg bg-black/75 hover:bg-black text-slate-200 text-xs px-2.5 py-1.5 border border-slate-700 backdrop-blur-sm transition"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                เปลี่ยนรูป
              </button>
            </div>

            {/* Instant Local Backup + Compression Info */}
            <div className="p-3.5 space-y-3 border-t border-slate-800">
              <button
                type="button"
                onClick={handleSaveOriginalLocally}
                className="w-full flex items-center justify-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 font-semibold py-2.5 px-3 text-xs transition"
              >
                {savedLocally ? (
                  <>
                    <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                    บันทึกรูปต้นฉบับลงเครื่องแล้ว ✓
                  </>
                ) : (
                  <>
                    <Download className="w-4 h-4" />
                    บันทึกรูปต้นฉบับลงเครื่องก่อน (Save Original)
                  </>
                )}
              </button>

              <div className="flex items-center justify-between text-[11px] font-mono text-slate-400">
                {compressing ? (
                  <span className="flex items-center gap-1.5 text-cyan-400">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    กำลังบีบอัดไฟล์สำหรับเน็ตช้า...
                  </span>
                ) : processed ? (
                  <>
                    <span>Raw: {formatBytes(processed.rawSize)}</span>
                    <span className="text-emerald-400">
                      Fast: {formatBytes(processed.thumbSize)}
                    </span>
                    <span className="text-cyan-400">
                      HD: {formatBytes(processed.originalSize)}
                    </span>
                  </>
                ) : null}
              </div>
            </div>
          </div>

          {/* Guest Details Form */}
          <div className="rounded-2xl border border-slate-800 bg-[#0f1624] p-4 space-y-4">
            <div>
              <label className="block font-mono text-xs text-slate-300 mb-1.5">
                guest_name <span className="text-rose-400">*</span>
              </label>
              <input
                type="text"
                required
                maxLength={60}
                value={guestName}
                onChange={(e) => setGuestName(e.target.value)}
                placeholder="ชื่อ / ชื่อเล่นของคุณ"
                className="w-full rounded-xl border border-slate-700 bg-[#090d16] px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-emerald-500 transition"
              />
            </div>

            <div>
              <label className="block font-mono text-xs text-slate-300 mb-1.5">
                relation_tag
              </label>
              <div className="flex flex-wrap gap-1.5">
                {RELATION_TAGS.map((tag) => {
                  const active = relationTag === tag;
                  return (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => setRelationTag(tag)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-mono border transition ${
                        active
                          ? "bg-emerald-500/20 border-emerald-500 text-emerald-300"
                          : "bg-[#090d16] border-slate-800 text-slate-400 hover:border-slate-700"
                      }`}
                    >
                      {tag}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="block font-mono text-xs text-slate-300 mb-1.5">
                congrats_message
              </label>
              <textarea
                rows={3}
                maxLength={500}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="เขียนคำอวยพรสั้นๆ..."
                className="w-full rounded-xl border border-slate-700 bg-[#090d16] px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-emerald-500 transition resize-none"
              />
              <p className="text-right font-mono text-[10px] text-slate-500 mt-1">
                {message.length}/500
              </p>
            </div>
          </div>

          {errorMsg && (
            <div className="flex items-start gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200">
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-400 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {queuedOfflineNotice && (
            <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 space-y-3">
              <div className="flex items-start gap-2.5 text-amber-200 text-xs">
                <WifiOff className="w-4 h-4 shrink-0 text-amber-400 mt-0.5" />
                <div className="space-y-1">
                  <p className="font-semibold">
                    บันทึกเข้าคิวออฟไลน์เรียบร้อยแล้ว!
                  </p>
                  <p className="text-amber-300/80">
                    ตอนนี้สัญญาณไม่เสถียรหรือไม่มีเน็ต
                    ระบบเก็บรูปและข้อความของคุณไว้ในเครื่องแล้ว
                    และจะส่งขึ้นบอร์ดให้อัตโนมัติทันทีที่มีสัญญาณ
                  </p>
                </div>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={resetForm}
                  className="flex-1 rounded-xl border border-amber-500/40 py-2 text-xs font-semibold text-amber-200 hover:bg-amber-500/20 transition"
                >
                  ถ่ายรูปเพิ่ม
                </button>
                <Link
                  href="/"
                  className="flex-1 text-center rounded-xl bg-amber-400 text-slate-950 py-2 text-xs font-semibold hover:bg-amber-300 transition"
                >
                  กลับหน้าบอร์ด
                </Link>
              </div>
            </div>
          )}

          {/* Upload Progress */}
          {uploading && (
            <div className="rounded-xl border border-slate-800 bg-[#0f1624] p-3.5 space-y-2">
              <div className="flex items-center justify-between text-xs font-mono">
                <span className="text-emerald-400 truncate">{statusText}</span>
                <span className="text-slate-300">{stage1Progress}%</span>
              </div>
              <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-emerald-500 transition-all duration-200"
                  style={{ width: `${stage1Progress}%` }}
                />
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={uploading || compressing || !processed || cooldownSec > 0}
            className="w-full flex items-center justify-center gap-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 disabled:cursor-not-allowed text-slate-950 font-bold py-3.5 px-4 text-sm transition shadow-lg shadow-emerald-500/20"
          >
            {uploading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                กำลังส่งขึ้นบอร์ด...
              </>
            ) : cooldownSec > 0 ? (
              <span>รอ {cooldownSec} วินาทีก่อนส่งรูปถัดไป</span>
            ) : (
              <>
                <Send className="w-4 h-4" />
                อัปโหลดและโพสต์คำอวยพร
              </>
            )}
          </button>
        </form>
      )}

      {/* Celebratory Popup Template after Upload */}
      {publishedEntry && (
        <CongratsPopupTemplate
          entry={publishedEntry}
          localPreviewUrl={previewUrl}
          originalFile={processed?.original}
          stage2Progress={stage2Progress}
          stage2Done={stage2Done}
          onTakeAnother={resetForm}
        />
      )}
    </div>
  );
}
