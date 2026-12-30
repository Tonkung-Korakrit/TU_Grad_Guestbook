# CODEBASE_MAP.md — Grad Guestbook (`grad-guestbook`)

> เอกสารสรุปโครงสร้างโปรเจกต์สำหรับ AI และนักพัฒนา เพื่อให้อ่านเข้าใจภาพรวม ตำแหน่งไฟล์ สัญลักษณ์สำคัญ และ Data Flow ได้ในครั้งเดียว

---

## 1. ภาพรวมและ Tech Stack

- **ชื่อโปรเจกต์:** `grad-guestbook` (TU Grad Guestbook — CS/Terminal Edition)
- **Framework:** Next.js `16.5.3` (App Router) + React `19.3.1` + TypeScript `5`
- **Styling:** Tailwind CSS v4 (`@tailwindcss/postcss`, `@tailwindcss/turbopack`) + `lucide-react`
- **Database & Realtime:** Supabase (`@supabase/supabase-js`) — PostgreSQL, RLS, RPC (`increment_like`, `decrement_like`), Supabase Realtime
- **Object Storage:** Cloudflare R2 ผ่าน S3-compatible SDK (`@aws-sdk/client-s3`, `@aws-sdk/s3-request-presigner`)
- **Client Image Processing:** `browser-image-compression` + HTML5 Canvas (สร้าง 2 เวอร์ชัน: Thumbnail WebP/JPEG และ HD Original JPEG/PNG)
- **PWA & Offline:** `@ducanh2912/next-pwa` (`public/sw.js`, `/~offline` fallback) + IndexedDB (`grad_guestbook_offline_db`)

---

## 2. โครงสร้างไฟล์ทั้งหมด (`src/`, `supabase/`, Config)

### 2.1 Pages (`src/app/`)

| ไฟล์ | Route / หน้าที่ | รายละเอียดสำคัญ |
| :--- | :--- | :--- |
| `src/app/layout.tsx` | Root Layout | โหลดฟอนต์ `Geist` / `Geist_Mono`, ตั้งค่า Dark theme (`#090d16`), PWA manifest, `NEXT_PUBLIC_GRADUATE_NAME`, `NEXT_PUBLIC_EVENT_TITLE` |
| `src/app/globals.css` | Global Styles | CSS variables, `.bg-terminal-grid`, `.no-scrollbar`, animations (`animate-cursor`, `animate-slide-up`) |
| `src/app/page.tsx` | `/` (หน้าหลักแกลเลอรี) | Server Component ที่ export `generateMetadata` (Dynamic OG สำหรับ `/?photo=<id>`) และ render `HomePageClient` |
| `src/app/upload/page.tsx` | `/upload` (หน้าถ่ายรูป/อวยพร) | Header ปุ่มกลับ + `NetworkStatusBanner` + `PhotoUploader` |
| `src/app/admin/page.tsx` | `/admin` (Admin Console) | ล็อกอินด้วย `ADMIN_PASSWORD` (`x-admin-password`), ค้นหา/กรอง (`all`, `visible`, `hidden`), สร้าง/แก้ไข/ซ่อน-แสดง/ลบถาวร |
| `src/app/~offline/page.tsx` | `/~offline` (PWA Fallback) | หน้าแจ้งเตือนเมื่อออฟไลน์ พร้อมปุ่มไป `/upload` เพื่อถ่ายรูปเข้าคิว |

### 2.2 API Routes (`src/app/api/`)

| ไฟล์ | Method | หน้าที่หลัก |
| :--- | :--- | :--- |
| `src/app/api/entries/route.ts` | `GET`, `POST` | `GET` ดึงรายการที่ `is_visible = true` แบบแบ่งหน้า (`offset`, `limit` สูงสุด 24, `count: "exact"`) หรือ `?id=`; `POST` ตรวจ profanity/rate-limit, insert ผ่าน `service_role`, และออก `uploadToken` |
| `src/app/api/entries/[id]/replies/route.ts` | `GET`, `POST`, `DELETE` | ระบบแชทคอมเมนต์ต่อรูป (`guestbook_replies`): แยกบทบาท `graduate`/`author`/`guest` ฝั่ง Server, กรองคำหยาบ, Rate limit 5s, และไม่ส่ง `client_fingerprint` ดิบ |
| `src/app/api/presign/route.ts` | `POST` | สร้าง R2 Presigned `PUT` URL (หมดอายุ 300 วิ) สำหรับ `stage: "thumb"` (max 1.5 MB) และ `stage: "original"` (max 12 MB); ตรวจคำหยาบด้วย `validateGuestbookContent` เมื่อ `stage === "thumb"` และมี `guestName` |
| `src/app/api/entries/complete-original/route.ts` | `POST` | ตรวจ `uploadToken` แล้วรับ `{ entryId, originalStorageKey }` (ต้องขึ้นต้นด้วย `originals/`) เพื่ออัปเดต `original_image_url` และ `original_storage_key` ลง Supabase ผ่าน `getSupabaseAdmin()` |
| `src/app/api/download/route.ts` | `GET` | Proxy ดาวน์โหลดรูปจาก `R2_PUBLIC_URL` โดยใส่ header `Content-Disposition: attachment` เพื่อเลี่ยงปัญหา CORS บนมือถือ/เบราว์เซอร์ |
| `src/app/api/relation-tags/route.ts` | `GET` | ดึงแท็กความสัมพันธ์ที่ใช้งานได้ (รวมค่าพื้นฐาน `RELATION_TAGS` + แท็กจาก `guestbook_relation_tags` ที่ `is_active = true`) |
| `src/app/api/admin/relation-tags/route.ts` | `GET`, `POST`, `PATCH`, `DELETE` | จัดการแท็กความสัมพันธ์เพิ่มเติมจากหน้า `/admin` (เพิ่ม / เปิด-ปิด / ลบ) |
| `src/app/api/admin/session/route.ts` | `GET`, `POST`, `DELETE` | ตรวจสอบ/สร้าง/ลบ HttpOnly Cookie session (`grad_admin_session`) สำหรับหน้า `/admin` |
| `src/app/api/admin/moderate/route.ts` | `GET`, `POST`, `PATCH`, `DELETE` | ตรวจสิทธิ์ด้วย HttpOnly Cookie หรือ `x-admin-password` (`isAdminRequestAuthorized`); `GET` รองรับ `offset`/`limit` (สูงสุด 500), `POST` สร้างใหม่, `PATCH` แก้ไข/ซ่อน-แสดง, `DELETE` ลบใน DB และลบไฟล์บน R2 (`deleteR2Object`) |

### 2.3 Components (`src/components/`)

#### Gallery (`src/components/gallery/`)
- `src/components/gallery/HomePageClient.tsx` — Client wrapper ของหน้า `/` (`TerminalBanner`, `NetworkStatusBanner`, `PhotoGrid`)
- `src/components/gallery/PhotoGrid.tsx` — Component หลักของหน้า `/`
  - โหลดฟีดจาก `/api/entries` + แคชลง `localStorage` (`grad_guestbook_feed_cache_v1`)
  - ดันรูปที่เพิ่งส่งของผู้ใช้ (`getMyLatestEntryId()`) ขึ้นเป็น Hero แรก
  - รองรับ Deep link `/?photo=<id>`
  - Subscribe Supabase Realtime (`postgres_changes` `INSERT` และ `UPDATE` บน `guestbook_entries`)
  - แสดง Hero Card ขนาดใหญ่ (แชร์ / ถูกใจ / ดาวน์โหลด), แถบ Collage Strip ด้านล่างแบบ Infinite Auto-Scroll, ปุ่มกล้องไป `/upload`, และ Modal "ทั้งหมด" (`showAllGrid`)
- `src/components/gallery/PhotoModal.tsx` — Modal ดูรูปขนาดใหญ่สไตล์ IG Post พร้อม `ZoomableImageViewport`, แถวปุ่มมินิมอล, และเปิด/ปิด `FloatingGlassChat`
- `src/components/gallery/FloatingGlassChat.tsx` — แชทลอยโปร่งแสงบนรูปภาพ (Glass Bubbles แยกซ้าย–ขวา, แยกบทบาท บัณฑิต/เจ้าของรูป/แขก, Real-time ผ่าน `guestbook_replies`)
- `src/components/gallery/LiveUploadToast.tsx` — Toast แจ้งเตือนมุมล่างเมื่อมีคนอื่นอัปโหลดรูปใหม่เข้ามาแบบ Realtime
- `src/components/gallery/PhotoCard.tsx` — Card UI (ปัจจุบันไม่ได้ถูก import ใช้งานใน `PhotoGrid.tsx`)

#### Camera & Upload (`src/components/camera/`)
- `src/components/camera/PhotoUploader.tsx` — UI ถ่ายรูป/เลือกจากอัลบั้ม (`cameraInputRef`, `galleryInputRef`), ย่อภาพ 2 ขนาดอัตโนมัติ (`processDualImage`), ปุ่มบันทึกรูปต้นฉบับลงเครื่องทันที, ฟอร์มชื่อ/แท็กความสัมพันธ์/คำอวยพร (ใช้ `LimitedInput` / `LimitedTextarea`), ตรวจคำหยาบ + Cooldown 10 วินาที, และเรียก `executeTwoStageUpload`
- `src/components/camera/CongratsPopupTemplate.tsx` — Popup แสดงความยินดีหลัง Stage 1 สำเร็จ พร้อมสถานะการอัปโหลด Stage 2 (HD Backup) และปุ่มเซฟรูป/แชร์/ถ่ายเพิ่ม/ดูแกลเลอรี

#### Shared UI (`src/components/ui/`)
- `src/components/ui/TerminalBanner.tsx` — Header ด้านบนพร้อม Typing Animation และลิงก์ไป `/admin`
- `src/components/ui/NetworkStatusBanner.tsx` — ตรวจจับ Offline / เน็ตช้า (`2g`, `3g`, `slow-2g`) และนับคิวใน IndexedDB เพื่อ Sync อัตโนมัติเมื่อกลับมาออนไลน์
- `src/components/ui/SafeImage.tsx` — `<img>` wrapper ที่สลับไปใช้ `FALLBACK_IMAGE_SRC` (`/images/fallback-photo.jpg`) เมื่อโหลดรูปไม่สำเร็จ
- `src/components/ui/AnimalAvatar.tsx` — Avatar SVG รูปสัตว์น่ารัก 12 แบบ สุ่มแบบคงที่จาก `seed` (`entry.id`) ใช้ใน Header การ์ดและ Modal
- `src/components/ui/RelationDropdown.tsx` — Custom Dropdown ตามธีมของเว็บสำหรับเลือกแท็กความสัมพันธ์ใน `/upload`
- `src/components/ui/LimitedFields.tsx` — `LimitedInput` และ `LimitedTextarea` ที่จัดการ `compositionstart`/`compositionend` ให้พิมพ์ภาษาไทยบน Android IME ได้โดยไม่ล้างข้อความเมื่อเกิน `maxLength`
- `src/components/ui/ZoomableImageViewer.tsx` — `ZoomableImageViewport` และ `FullscreenImageModal` รองรับ Pinch-to-zoom, Double-tap, Scroll wheel, และ Drag/Pan (1x–4x)

### 2.4 Libraries & Types (`src/lib/`, `src/types/`)

| ไฟล์ | หน้าที่ / Exports หลัก |
| :--- | :--- |
| `src/types/database.ts` | `GuestbookMediaItem`, `GuestbookEntry`, `NewGuestbookEntry`, `MAX_GUEST_NAME_LENGTH` (40), `MAX_RELATION_TAG_LENGTH` (30), `MAX_MESSAGE_LENGTH` (150), `RELATION_TAGS` |
| `src/lib/supabase.ts` | `isSupabaseConfigured()`, `getSupabaseClient()` (browser singleton + Realtime), `getSupabaseAdmin()` (ใช้ `SUPABASE_SERVICE_ROLE_KEY`) |
| `src/lib/r2.ts` | `isR2Configured()`, `getR2Client()`, `getR2BucketName()`, `getR2PublicUrl()`, `deleteR2Object()` |
| `src/lib/imageProcessor.ts` | `processDualImage()` (Thumbnail max 1000px WebP/JPEG <= ~350KB + Original max 4000px JPEG/PNG <= 2.5MB, คง orientation อัตโนมัติ), `formatBytes()`, `triggerDownload()` |
| `src/lib/uploadPipeline.ts` | `executeTwoStageUpload()`, `runStage2OriginalUpload()`, `runStage2AlbumOriginals()`, `flushOfflineQueue()` |
| `src/lib/mediaHelpers.ts` | `getEntryMediaItems()` (แปลง `media_items` JSONB หรือ fallback รูปเดี่ยวเป็น array ของอัลบั้ม) |
| `src/lib/offlineQueue.ts` | IndexedDB (`grad_guestbook_offline_db` / `pending_uploads`): `enqueuePendingUpload()`, `getPendingUploads()`, `removePendingUpload()` |
| `src/lib/retryFetch.ts` | `retryFetch()` (timeout + exponential backoff), `uploadWithProgress()` (XHR `PUT` พร้อม progress % และ retry) |
| `src/lib/profanityFilter.ts` | `containsProfanity()`, `validateGuestbookContent()` (กรองคำหยาบไทย/อังกฤษ + leet-speak + zero-width char) |
| `src/lib/clientFingerprint.ts` | จัดการ `localStorage`: `getClientFingerprint()`, `getRemainingCooldownSeconds()` / `recordUploadTimestamp()` (10s), `setMyLatestEntryId()` / `getMyLatestEntryId()`, `getLikedEntryIds()` / `toggleLikedEntryId()` |
| `src/lib/shareHelper.ts` | `shareGuestbookEntry()` (Web Share API พร้อม fallback คัดลอกลิงก์ `/?photo=<id>`) |
| `src/lib/smartWrap.ts` | `formatSmartWrap()` (ใช้ `Intl.Segmenter("th")` แทรก `\u200B` เพื่อตัดคำภาษาไทยสวยงาม) |
| `src/lib/uploadToken.ts` | `createUploadToken()`, `verifyUploadToken()` (HMAC-SHA256 + `timingSafeEqual` ผูก `entryId` กับ Stage 2) |
| `src/lib/adminAuth.ts` | `verifyAdminPassword()`, `createAdminSessionToken()`, `verifyAdminSessionToken()`, `isAdminRequestAuthorized()` |
| `src/lib/zipBuilder.ts` | `buildZipBlob()` (สร้างไฟล์ `.zip` แบบ STORE พร้อม UTF-8 filenames สำหรับ Export ใน `/admin`) |
| `src/lib/avatarSeed.ts` | `hashAvatarSeed()`, `resolveEntryAuthorAvatarSeed()` (แฮช `client_fingerprint` เป็น `author_avatar_seed` ฝั่ง Server โดยไม่เปิดเผย Token ดิบ) |
| `src/lib/pendingFileStore.ts` | `MAX_BATCH_PHOTOS` (5), `setPendingPickedFiles()`, `consumePendingPickedFiles()` (ส่งต่อไฟล์ที่เลือกจากปุ่มกล้องหน้า `/` เข้า `/upload` ในคลิกเดียว รองรับสูงสุด 5 รูป) |
| `src/lib/guestbookQueries.ts` | `getVisibleGuestbookPage()`, `getSingleVisibleEntry()`, `getActiveRelationTagsList()` (ใช้ร่วมกันระหว่าง SSR `src/app/page.tsx` และ API routes) |
| `src/lib/relationHelpers.ts` | `isSpecialPinkTag()`, `formatRelationTagDisplay()`, `getRelationBadgeColorClass()` (ตกแต่ง badge พิเศษ `Ivy-chan 💖`) |

### 2.5 Database & Config

- `supabase/schema.sql` — ตาราง `guestbook_entries` (รองรับ `media_items JSONB` สำหรับโพสต์แบบอัลบั้ม 1–5 รูป), `guestbook_replies`, และ `guestbook_relation_tags`, Index, RPC `increment_like` / `decrement_like`, RLS policies, และ Supabase Realtime publication
- `next.config.ts` — ตั้งค่า `@ducanh2912/next-pwa` (ปิดใน dev, cache รูป `StaleWhileRevalidate` 120 รูป / 7 วัน), `images: { unoptimized: true }`
- `public/manifest.json` — PWA manifest (`GradBook`, standalone, `#090d16`)

---

## 3. Data Flows สำคัญ

1. **Two-Stage Upload (`PhotoUploader` -> `uploadPipeline` -> R2 + Supabase)**
   - Client ประมวลผลภาพเป็น 2 ไฟล์ (`processDualImage`)
   - **Stage 1 (Blocking):** ขอ Presigned URL (`POST /api/presign` `stage: "thumb"`) -> อัปโหลด Thumbnail ไป R2 (`uploadWithProgress`) -> Insert แถวใหม่ลง Supabase ผ่าน `anon` client -> แสดง `CongratsPopupTemplate`
   - **Stage 2 (Background):** ขอ Presigned URL (`stage: "original"`) -> อัปโหลดรูป HD ไป R2 -> เรียก `POST /api/entries/complete-original` เพื่ออัปเดต `original_image_url` ลง DB ด้วย Service Role
2. **Offline Queue (`offlineQueue` + `NetworkStatusBanner`)**
   - หากออฟไลน์หรือ Stage 1/2 ล้มเหลว ข้อมูลและ Blob จะถูกเก็บใน IndexedDB (`pending_uploads`)
   - เมื่อ `window` กลับมา `online` หรือกด "ส่งตอนนี้" `flushOfflineQueue()` จะทยอยส่งรายการค้างและลบออกจาก IndexedDB
3. **Admin Moderation (`/admin` -> `/api/admin/moderate`)**
   - ใช้ Header `x-admin-password` เทียบกับ `ADMIN_PASSWORD` และใช้ `getSupabaseAdmin()` (bypass RLS) เพื่อดู/แก้ไข/ซ่อน/ลบรายการ รวมถึงลบไฟล์บน R2

---

## 4. Environment Variables ที่โค้ดใช้งาน

- `NEXT_PUBLIC_SUPABASE_URL` — URL ของ Supabase project
- `NEXT_PUBLIC_SUPABASE_ANON_KEY` — Supabase anon/publishable key (ใช้ใน `src/lib/supabase.ts`)
- `SUPABASE_SERVICE_ROLE_KEY` — Supabase service role key (ใช้ฝั่ง server ใน `complete-original` และ `admin/moderate`)
- `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME`, `R2_PUBLIC_URL` — Cloudflare R2
- `ADMIN_PASSWORD` — รหัสผ่านเข้าหน้า `/admin`
- `NEXT_PUBLIC_GRADUATE_NAME`, `NEXT_PUBLIC_EVENT_TITLE` — ชื่อบัณฑิตและชื่องาน (Optional)

---

## 5. Commands (`package.json`)

- `npm run dev` — รัน dev server (`next dev`)
- `npm run build` — build production (`next build --webpack` เพื่อให้ทำงานร่วมกับ `next-pwa`)
- `npm run start` — รัน production server
- `npm run lint` — รัน ESLint

---

## 6. ข้อควรระวัง / จุดที่พบปัญหาในโค้ดปัจจุบัน

1. **`.env.example` มีข้อมูล Key/Password จริงปะปนอยู่** และใช้ชื่อตัวแปร `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` แทน `NEXT_PUBLIC_SUPABASE_ANON_KEY` ที่ `src/lib/supabase.ts` เรียกใช้
2. **`README.md` มี Git merge conflict markers ค้างอยู่** (`<<<<<<< HEAD` / `=======` / `>>>>>>>`)
3. **Security / Abuse:**
   - `/api/presign` และ `/api/entries/complete-original` ยังไม่มี Rate limiting หรือการตรวจสอบสิทธิ์เจ้าของ `entryId`
   - `supabase/schema.sql` อนุญาตให้ `anon` INSERT ลง `guestbook_entries` โดยตรงจาก Client ทำให้สามารถส่งข้อมูลข้าม `/api/presign` profanity filter ได้
   - `increment_like` / `decrement_like` ไม่ได้ตรวจซ้ำฝั่ง DB (กันแค่ `localStorage`)
4. **Realtime & Pagination Edge Cases:**
   - `PhotoGrid.tsx` ยังไม่ได้ handle Realtime `DELETE` event (ถ้า Admin ลบถาวร หน้าจอผู้ใช้ที่เปิดค้างไว้จะยังเห็นจนกว่าจะรีเฟรช)
   - `/api/admin/moderate` `GET` จำกัด `.limit(200)` และไม่มี pagination
   - `executeTwoStageUpload` หาก `/api/presign` ตอบ 400 (เช่น ติดคำหยาบ) จะถูก catch แล้วนำเข้า Offline Queue แทนที่จะแจ้ง error กลับผู้ใช้ทันที
5. **Dead Code / Scripts:**
   - `src/components/gallery/PhotoCard.tsx` ไม่ได้ถูกใช้งาน
   - `"prod": "next build --webpack & npm start"` ใน `package.json` ใช้ `&` ตัวเดียวซึ่งทำงานไม่ถูกต้องบน PowerShell / อาจรันพร้อมกันใน bash (ควรเป็น `&&`)
