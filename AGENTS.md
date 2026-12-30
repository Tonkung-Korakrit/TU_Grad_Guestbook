<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## Project Overview (`grad-guestbook` / TU_Grad_Guestbook)

โปรเจกต์นี้คือ **Interactive Graduation Guestbook (CS/Terminal Edition)** เว็บแอปสมุดอวยพรรับปริญญาแบบเรียลไทม์ที่ออกแบบมาให้รองรับการใช้งานบนมือถือและเน็ตช้า/ออฟไลน์ในงานรับปริญญา (PWA)

### ความสามารถหลักของระบบ
1. **ถ่ายรูปและส่งคำอวยพร (`/upload`)**
   - เปิดกล้องถ่ายรูปหรือเลือกจากอัลบั้มบนมือถือ พร้อมปุ่มบันทึกรูปต้นฉบับลงเครื่องผู้ใช้ได้ทันที
   - ย่อรูปฝั่ง Client อัตโนมัติเป็น 2 เวอร์ชัน (`processDualImage`): Thumbnail (~200–350 KB) สำหรับขึ้นบอร์ดเร็ว และ High-Res Original (สูงสุด 4000px) สำหรับสำรองและดาวน์โหลด HD
   - ฟอร์มกรอกชื่อ/ชื่อเล่น, แท็กความสัมพันธ์ (`RELATION_TAGS`), และคำอวยพร พร้อมตัวนับอักษรที่รองรับ Android Thai IME (`LimitedInput`/`LimitedTextarea`), ระบบกรองคำหยาบไทย/อังกฤษ (`profanityFilter`), และ Cooldown 10 วินาที
   - **Two-Stage Upload:** อัปโหลด Thumbnail + บันทึกข้อมูลขึ้นบอร์ดก่อนเพื่อให้แสดงผลทันที แล้วอัปโหลดไฟล์ HD ตามหลังแบบ Background
2. **แกลเลอรีเรียลไทม์ (`/`)**
   - แสดงรูปเด่นแบบ Hero Card พร้อมปุ่ม **ถูกใจ (Like)**, **แชร์ลิงก์ (`/?photo=<id>`)**, และ **ดาวน์โหลดภาพความชัดสูง** (ผ่าน Proxy `/api/download`)
   - แถบ Collage Strip ด้านล่างแบบ Infinite Auto-Scroll และ Modal ดูรูปทั้งหมดแบบ Grid พร้อมตัวดูภาพซูมได้ (`ZoomableImageViewport`)
   - อัปเดตรูปใหม่และยอดไลก์แบบ Real-time ผ่าน Supabase Realtime พร้อม Toast แจ้งเตือนเมื่อมีผู้ร่วมยินดีโพสต์รูปใหม่
3. **โหมดออฟไลน์และเน็ตช้า (PWA + IndexedDB)**
   - หากไม่มีสัญญาณหรืออัปโหลดไม่สำเร็จ ระบบจะเก็บภาพและคำอวยพรเข้าคิวใน IndexedDB (`offlineQueue`) และซิงค์ขึ้นบอร์ดอัตโนมัติเมื่อกลับมาออนไลน์ (`NetworkStatusBanner`)
   - มีหน้า `/~offline` เป็น PWA fallback
4. **ระบบจัดการหลังบ้าน (`/admin`)**
   - ป้องกันด้วยรหัสผ่าน (`ADMIN_PASSWORD`) สามารถค้นหา กรองสถานะ (แสดงอยู่/ซ่อนอยู่) เพิ่มรายการ แก้ไขข้อความ ซ่อน/แสดง และลบรายการถาวรพร้อมลบไฟล์บน Cloudflare R2

> สำหรับตำแหน่งไฟล์, API routes, Database schema, และ Data flow ทั้งหมด ให้อ่านที่ [CODEBASE_MAP.md](./CODEBASE_MAP.md) ก่อนแก้ไขโค้ด
