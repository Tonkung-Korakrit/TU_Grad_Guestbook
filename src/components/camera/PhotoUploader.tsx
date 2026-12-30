"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Camera,
  ImagePlus,
  ImageDown,
  Loader2,
  Check,
  AlertCircle,
  WifiOff,
  RotateCcw,
  SearchSparkles,
} from "lucide-react";
import { FullscreenImageModal } from "@/components/ui/ZoomableImageViewer";
import {
  LimitedInput,
  LimitedTextarea,
} from "@/components/ui/LimitedFields";
import {
  DualProcessedImages,
  formatBytes,
  processDualImage,
} from "@/lib/imageProcessor";
import {
  getClientFingerprint,
  getRemainingCooldownSeconds,
  recordUploadTimestamp,
  setMyLatestEntryId,
  setSavedGuestName,
} from "@/lib/clientFingerprint";
import { validateGuestbookContent } from "@/lib/profanityFilter";
import { executeTwoStageUpload } from "@/lib/uploadPipeline";
import {
  GuestbookEntry,
  MAX_GUEST_NAME_LENGTH,
  MAX_MESSAGE_LENGTH,
  MAX_RELATION_TAG_LENGTH,
  RELATION_TAGS,
} from "@/types/database";
import { CongratsPopupTemplate } from "./CongratsPopupTemplate";

export function PhotoUploader() {
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);
  const uploadSeqRef = useRef(0);

  const [rawFile, setRawFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string>("");
  const [processed, setProcessed] = useState<DualProcessedImages | null>(null);
  const [compressing, setCompressing] = useState(false);
  const [savedLocally, setSavedLocally] = useState(false);

  const [guestName, setGuestName] = useState("");
  const [relationTag, setRelationTag] = useState<string>(RELATION_TAGS[0]);
  const [customRelationTag, setCustomRelationTag] = useState("");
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
  const [showFullPreview, setShowFullPreview] = useState(false);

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
    uploadSeqRef.current += 1;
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

    if (!guestName.trim() || guestName.trim().length > MAX_GUEST_NAME_LENGTH) {
      setErrorMsg(
        `กรุณาใส่ชื่อหรือชื่อเล่น (ไม่เกิน ${MAX_GUEST_NAME_LENGTH} ตัวอักษร)`
      );
      return;
    }

    const normalizedMessage = message.replace(/\n{3,}/g, "\n\n").trim();
    if (normalizedMessage.length > MAX_MESSAGE_LENGTH) {
      setErrorMsg(`คำอวยพรต้องไม่เกิน ${MAX_MESSAGE_LENGTH} ตัวอักษร`);
      return;
    }

    const finalRelationTag =
      relationTag === "Other" && customRelationTag.trim()
        ? customRelationTag.trim().slice(0, MAX_RELATION_TAG_LENGTH)
        : relationTag;

    const profanityError = validateGuestbookContent({
      guestName: guestName.trim(),
      relationTag: finalRelationTag,
      message: normalizedMessage,
    });
    if (profanityError) {
      setErrorMsg(profanityError);
      return;
    }

    const remaining = getRemainingCooldownSeconds();
    if (remaining > 0) {
      setErrorMsg(`กรุณารอสักครู่ (${remaining} วินาที) ก่อนอัปโหลดรูปถัดไป`);
      return;
    }

    const currentUploadSeq = ++uploadSeqRef.current;

    setUploading(true);
    setStage1Progress(5);
    setStage2Progress(0);
    setStage2Done(false);
    setStatusText("กำลังเตรียมอัปโหลด...");

    try {
      const result = await executeTwoStageUpload(
        {
          guestName: guestName.trim().slice(0, MAX_GUEST_NAME_LENGTH),
          relationTag: finalRelationTag,
          message: normalizedMessage || null,
          thumbBlob: processed.thumbnail,
          thumbType: processed.thumbnail.type || "image/webp",
          originalBlob: processed.original,
          originalType: processed.original.type || "image/jpeg",
          clientFingerprint: getClientFingerprint(),
        },
        {
          onStage1Progress: (pct) => {
            if (uploadSeqRef.current === currentUploadSeq) setStage1Progress(pct);
          },
          onStage1Complete: (entry) => {
            recordUploadTimestamp();
            setMyLatestEntryId(entry.id);
            setSavedGuestName(entry.guest_name);
            setCooldownSec(10);
            if (uploadSeqRef.current === currentUploadSeq) {
              setPublishedEntry(entry);
            }
          },
          onStage2Progress: (pct) => {
            if (uploadSeqRef.current === currentUploadSeq) setStage2Progress(pct);
          },
          onStage2Complete: (originalUrl) => {
            if (uploadSeqRef.current !== currentUploadSeq) return;
            setStage2Done(true);
            setPublishedEntry((prev) =>
              prev ? { ...prev, original_image_url: originalUrl } : prev
            );
          },
          onStatusText: (txt) => {
            if (uploadSeqRef.current === currentUploadSeq) setStatusText(txt);
          },
        }
      );

      if (result.queuedOffline) {
        recordUploadTimestamp();
        setCooldownSec(10);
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
    <div className="w-full max-w-md mx-auto flex-1 min-h-0 flex flex-col px-4 py-3 overflow-x-hidden">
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
        /* Centered Inviting Capture Modal */
        <div className="flex-1 flex items-center justify-center overflow-y-auto overflow-x-hidden py-2">
          <div className="relative w-full max-w-full">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 rounded-3xl bg-emerald-500/10 blur-xl"
            />

          <div className="relative rounded-3xl border border-white/10 bg-[#0d131f]/95 backdrop-blur-md p-6 sm:p-8 text-center shadow-[0_24px_70px_rgba(0,0,0,0.9)] space-y-6">
            {/* Floating Borderless Camera Button */}
            <button
              type="button"
              onClick={() => cameraInputRef.current?.click()}
              aria-label="เปิดกล้องถ่ายรูป"
              className="group mx-auto w-24 h-24 rounded-full bg-gradient-to-br from-emerald-400 to-teal-500 hover:from-emerald-300 hover:to-teal-400 hover:-translate-y-1 active:scale-95 flex items-center justify-center text-slate-950 shadow-[0_18px_42px_rgba(0,0,0,0.85),0_8px_28px_rgba(16,185,129,0.45)] transition"
            >
              <Camera className="w-10 h-10 group-hover:scale-110 transition-transform" />
            </button>

            <div className="space-y-2">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 border border-emerald-500/25 px-3 py-1 text-[11px] text-emerald-300 font-medium">
                {/* <Sparkles className="w-3 h-3" /> */}
                <span>เก็บภาพความทรงจำวันรับปริญญา</span>
              </div>
              <h1 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
                มาถ่ายรูปร่วมยินดีกันเต๊อะ !!!
              </h1>
              <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">
                แตะปุ่มด้านล่างเพื่อเปิดกล้องถ่ายรูป หรือเลือกรูปจากอัลบั้ม
                <br />
                ส่งไวแม้เน็ตช้า พร้อมเซฟต้นฉบับเก็บลงเครื่องได้ทันที
              </p>
            </div>

            <div className="space-y-2.5 pt-1">
              <button
                type="button"
                onClick={() => cameraInputRef.current?.click()}
                className="w-full flex items-center justify-center gap-2.5 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-400 hover:from-emerald-400 hover:to-teal-300 active:scale-[0.98] text-slate-950 font-bold py-4 px-5 text-base shadow-lg shadow-emerald-500/25 transition"
              >
                <Camera className="w-5 h-5" />
                เปิดกล้องถ่ายรูป
              </button>

              <button
                type="button"
                onClick={() => galleryInputRef.current?.click()}
                className="w-full flex items-center justify-center gap-2 rounded-2xl border border-white/10 hover:border-white/25 bg-white/[0.03] hover:bg-white/[0.06] active:scale-[0.98] text-slate-200 font-medium py-3.5 px-5 text-sm transition"
              >
                <ImagePlus className="w-4 h-4 text-cyan-300" />
                เลือกจากอัลบั้มรูป
              </button>
            </div>
          </div>
        </div>
        </div>
      ) : (
        /* Fixed Photo Preview + Independently Scrollable Details Box */
        <form
          onSubmit={handleSubmit}
          className="flex-1 min-h-0 flex flex-col gap-3"
        >
          {/* Fixed Photo Preview Card (never scrolls away) */}
          <div className="shrink-0 rounded-3xl border border-white/10 bg-[#0d131f] shadow-[0_20px_50px_rgba(0,0,0,0.85)] overflow-hidden">
            <div className="relative bg-[#05070c] h-[28dvh] min-h-[180px] max-h-[260px] flex items-center justify-center overflow-hidden">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={previewUrl}
                alt="ภาพตัวอย่าง"
                onClick={() => setShowFullPreview(true)}
                className="w-full h-full object-contain cursor-zoom-in"
              />

              {/* Top-left Compression Status Pill */}
              <div className="absolute top-3 left-3 z-10">
                {compressing ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-black/70 backdrop-blur-md border border-white/10 px-3 py-1 text-[11px] text-slate-200">
                    <Loader2 className="w-3 h-3 animate-spin text-emerald-400" />
                    กำลังย่อภาพ...
                  </span>
                ) : processed ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-black/70 backdrop-blur-md border border-emerald-500/30 px-3 py-1 text-[11px] text-emerald-300">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                    พร้อมส่ง ({formatBytes(processed.thumbSize)})
                  </span>
                ) : null}
              </div>

              {/* Top-right Change Photo Pill */}
              <button
                type="button"
                onClick={resetForm}
                disabled={uploading}
                className="absolute top-3 right-3 z-10 inline-flex items-center gap-1.5 rounded-full bg-black/70 hover:bg-black/90 backdrop-blur-md border border-white/15 text-white text-xs px-3 py-1.5 transition disabled:opacity-50"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                ถ่ายใหม่
              </button>

              {/* Bottom-right Fullscreen 100% Preview Button */}
              <button
                type="button"
                onClick={() => setShowFullPreview(true)}
                aria-label="ดูภาพเต็มขนาด"
                title="ดูภาพเต็มขนาด 100%"
                className="absolute bottom-3 right-3 z-10 p-2 rounded-full bg-black/65 hover:bg-black/90 backdrop-blur-md border border-white/15 text-white/90 transition"
              >
                <SearchSparkles className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Instant Save to Device Bar */}
            <div className="p-2.5 bg-[#090d16]/90 border-t border-white/10">
              <button
                type="button"
                onClick={handleSaveOriginalLocally}
                className={`w-full flex items-center justify-center gap-2 rounded-xl py-2 px-3 text-xs font-semibold transition ${
                  savedLocally
                    ? "bg-emerald-500/15 border border-emerald-500/40 text-emerald-300"
                    : "bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 text-slate-200"
                }`}
              >
                {savedLocally ? (
                  <>
                    <Check className="w-4 h-4 text-emerald-400" />
                    บันทึกรูปต้นฉบับลงเครื่องแล้ว
                  </>
                ) : (
                  <>
                    <ImageDown className="w-4 h-4 text-emerald-400" />
                    บันทึกรูปต้นฉบับลงเครื่อง ({formatBytes(rawFile.size)})
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Scrollable Form Details Box Only */}
          <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain space-y-4 rounded-3xl border border-white/10 bg-[#0d131f] p-4 sm:p-5 shadow-xl">
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-semibold text-slate-200">
                  ชื่อ / ชื่อเล่น <span className="text-rose-400">*</span>
                </label>
                <span
                  className={`font-mono text-[10px] ${
                    guestName.length >= MAX_GUEST_NAME_LENGTH
                      ? "text-amber-400"
                      : "text-slate-500"
                  }`}
                >
                  {guestName.length}/{MAX_GUEST_NAME_LENGTH}
                </span>
              </div>
              <LimitedInput
                type="text"
                required
                maxLength={MAX_GUEST_NAME_LENGTH}
                defaultValue={guestName}
                onValueChange={setGuestName}
                placeholder="เช่น ต้นคุง CSTU ..."
                className="w-full rounded-xl border border-slate-800 bg-[#090d16] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-emerald-400 focus:ring-2 focus:ring-emerald-500/20 transition"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-200 mb-2">
                ความสัมพันธ์
              </label>
              <div className="flex flex-wrap gap-1.5">
                {RELATION_TAGS.map((tag) => {
                  const active = relationTag === tag;
                  return (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => setRelationTag(tag)}
                      className={`px-3 py-1.5 rounded-full text-xs font-medium border transition ${
                        active
                          ? "bg-emerald-500/20 border-emerald-400/70 text-emerald-300 shadow-sm shadow-emerald-500/20"
                          : "bg-[#090d16] border-slate-800 text-slate-400 hover:border-slate-700 hover:text-slate-200"
                      }`}
                    >
                      {tag}
                    </button>
                  );
                })}
              </div>
              {relationTag === "Other" && (
                <LimitedInput
                  type="text"
                  maxLength={MAX_RELATION_TAG_LENGTH}
                  defaultValue={customRelationTag}
                  onValueChange={setCustomRelationTag}
                  placeholder="ระบุความสัมพันธ์เพิ่มเติม (ไม่บังคับ)"
                  className="mt-2.5 w-full rounded-xl border border-slate-800 bg-[#090d16] px-3.5 py-2 text-xs text-white placeholder:text-slate-600 focus:outline-none focus:border-emerald-400 transition"
                />
              )}
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-semibold text-slate-200">
                  คำอวยพร
                </label>
                <span
                  className={`font-mono text-[10px] ${
                    message.length >= MAX_MESSAGE_LENGTH
                      ? "text-amber-400"
                      : "text-slate-500"
                  }`}
                >
                  {message.length}/{MAX_MESSAGE_LENGTH}
                </span>
              </div>
              <LimitedTextarea
                rows={3}
                maxLength={MAX_MESSAGE_LENGTH}
                defaultValue={message}
                onValueChange={setMessage}
                placeholder="เขียนคำอวยพรสั้นๆ ให้บัณฑิต..."
                className="w-full rounded-xl border border-slate-800 bg-[#090d16] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-emerald-400 focus:ring-2 focus:ring-emerald-500/20 transition resize-none"
              />
            </div>

            {errorMsg && (
              <div className="flex items-start gap-2 rounded-2xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200">
                <AlertCircle className="w-4 h-4 shrink-0 text-rose-400 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            {queuedOfflineNotice && (
              <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-3.5 space-y-3">
                <div className="flex items-start gap-2.5 text-amber-200 text-xs">
                  <WifiOff className="w-4 h-4 shrink-0 text-amber-400 mt-0.5" />
                  <div className="space-y-1">
                    <p className="font-semibold">บันทึกเข้าคิวออฟไลน์เรียบร้อย</p>
                    <p className="text-amber-200/80">
                      ระบบจะอัปโหลดขึ้นบอร์ดให้อัตโนมัติทันทีที่มีสัญญาณ
                    </p>
                  </div>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={resetForm}
                    className="flex-1 rounded-xl border border-amber-500/40 py-2 text-xs font-medium text-amber-200 hover:bg-amber-500/20 transition"
                  >
                    ถ่ายรูปเพิ่ม
                  </button>
                  <Link
                    href="/"
                    className="flex-1 text-center rounded-xl bg-amber-400 text-slate-950 py-2 text-xs font-semibold hover:bg-amber-300 transition"
                  >
                    กลับแกลเลอรี
                  </Link>
                </div>
              </div>
            )}

            {uploading && (
              <div className="rounded-2xl border border-white/10 bg-[#090d16] p-3 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-emerald-400 truncate">{statusText}</span>
                  <span className="font-mono text-slate-300">
                    {stage1Progress}%
                  </span>
                </div>
                <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-emerald-500 to-teal-400 transition-all duration-200"
                    style={{ width: `${stage1Progress}%` }}
                  />
                </div>
              </div>
            )}
          </div>

          <button
            type="submit"
            disabled={uploading || compressing || !processed || cooldownSec > 0}
            className="shrink-0 w-full flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-400 hover:from-emerald-400 hover:to-teal-300 disabled:opacity-50 disabled:cursor-not-allowed active:scale-[0.98] text-slate-950 font-bold py-3.5 px-5 text-sm sm:text-base shadow-lg shadow-emerald-500/25 transition"
          >
            {uploading ? (
              <>
                <Loader2 className="w-5 h-5 animate-spin" />
                กำลังอัปโหลด...
              </>
            ) : cooldownSec > 0 ? (
              <span>รอ {cooldownSec} วินาที</span>
            ) : (
              <>
                ส่งคำอวยพร
              </>
            )}
          </button>
        </form>
      )}

      {showFullPreview && previewUrl && (
        <FullscreenImageModal
          src={previewUrl}
          alt="ภาพตัวอย่างขนาดเต็ม"
          title="ดูภาพก่อนอัปโหลด (100%)"
          onClose={() => setShowFullPreview(false)}
        />
      )}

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
