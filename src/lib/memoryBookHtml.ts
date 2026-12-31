export interface MemoryBookReplyInput {
  sender_role: string;
  sender_name: string;
  message: string;
  created_at: string;
}

export interface MemoryBookEntryInput {
  id: string;
  guest_name: string;
  relation_tag: string | null;
  message: string | null;
  likes_count: number;
  is_graduate_post?: boolean;
  created_at: string;
  localPhotoPaths: string[];
  replies: MemoryBookReplyInput[];
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatThaiDate(iso: string): string {
  try {
    return new Date(iso).toLocaleString("th-TH", {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

export function buildOfflineMemoryBookHtml(params: {
  graduateName: string;
  eventTitle: string;
  entries: MemoryBookEntryInput[];
}): string {
  const { graduateName, eventTitle, entries } = params;
  const totalPhotos = entries.reduce(
    (sum, e) => sum + Math.max(1, e.localPhotoPaths.length),
    0
  );
  const totalLikes = entries.reduce((sum, e) => sum + (e.likes_count || 0), 0);
  const totalReplies = entries.reduce((sum, e) => sum + e.replies.length, 0);
  const uniqueTags = Array.from(
    new Set(
      entries
        .map((e) => (e.relation_tag || "").trim())
        .filter((t) => t.length > 0)
    )
  );

  const graduateEntries = entries.filter((e) => e.is_graduate_post);
  const guestEntries = entries.filter((e) => !e.is_graduate_post);

  const renderCard = (entry: MemoryBookEntryInput) => {
    const photosHtml =
      entry.localPhotoPaths.length > 0
        ? `<div class="photos ${entry.localPhotoPaths.length > 1 ? "multi" : ""}">${entry.localPhotoPaths
            .map(
              (src) =>
                `<img src="${escapeHtml(src)}" alt="${escapeHtml(entry.guest_name)}" loading="lazy" />`
            )
            .join("")}</div>`
        : "";

    const tagHtml = entry.relation_tag
      ? `<span class="tag">${escapeHtml(entry.relation_tag)}</span>`
      : "";

    const gradBadge = entry.is_graduate_post
      ? `<span class="tag grad">เจ้าตัว</span>`
      : "";

    const msgHtml = entry.message
      ? `<p class="message">${escapeHtml(entry.message).replace(/\n/g, "<br />")}</p>`
      : "";

    const repliesHtml =
      entry.replies.length > 0
        ? `<div class="replies">${entry.replies
            .map((r) => {
              const roleLabel =
                r.sender_role === "graduate"
                  ? "บัณฑิต"
                  : r.sender_role === "author"
                  ? "เจ้าของรูป"
                  : "เพื่อน";
              return `<div class="reply"><strong>${escapeHtml(r.sender_name)}</strong> <span class="role">(${roleLabel})</span>: ${escapeHtml(r.message)}</div>`;
            })
            .join("")}</div>`
        : "";

    return `
      <article class="card" data-tag="${escapeHtml(entry.relation_tag || "")}" data-search="${escapeHtml(`${entry.guest_name} ${entry.relation_tag || ""} ${entry.message || ""}`.toLowerCase())}">
        <header class="card-head">
          <div>
            <h3>${escapeHtml(entry.guest_name)} ${gradBadge} ${tagHtml}</h3>
            <time>${escapeHtml(formatThaiDate(entry.created_at))}</time>
          </div>
          <span class="likes">♥ ${entry.likes_count || 0}</span>
        </header>
        ${photosHtml}
        <div class="card-body">
          ${msgHtml}
          ${repliesHtml}
        </div>
      </article>
    `;
  };

  return `<!DOCTYPE html>
<html lang="th">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(graduateName)} — Offline Memory Book</title>
  <style>
    :root {
      --bg: #090d16;
      --card: #111928;
      --border: rgba(255,255,255,0.1);
      --text: #f1f5f9;
      --muted: #94a3b8;
      --accent: #34d399;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: system-ui, -apple-system, "Segoe UI", sans-serif;
      background: var(--bg);
      color: var(--text);
      line-height: 1.55;
      padding: 24px 16px 64px;
    }
    .wrap { max-width: 1100px; margin: 0 auto; }
    .hero {
      border: 1px solid var(--border);
      background: linear-gradient(135deg, #0d1422, #0b1b20);
      border-radius: 24px;
      padding: 24px;
      margin-bottom: 24px;
    }
    .hero h1 { margin: 0 0 6px; font-size: 24px; color: #fff; }
    .hero p { margin: 0; color: var(--muted); font-size: 13px; }
    .stats {
      display: flex; flex-wrap: wrap; gap: 10px; margin-top: 16px;
    }
    .stat {
      background: rgba(255,255,255,0.05);
      border: 1px solid var(--border);
      border-radius: 999px;
      padding: 6px 14px;
      font-size: 12px;
      font-family: ui-monospace, monospace;
    }
    .toolbar {
      display: flex; flex-wrap: wrap; gap: 10px; align-items: center;
      margin-top: 18px;
    }
    .toolbar input {
      flex: 1; min-width: 200px;
      background: #090d16; color: #fff;
      border: 1px solid var(--border); border-radius: 12px;
      padding: 9px 14px; font-size: 13px;
    }
    .btn {
      background: var(--accent); color: #052e16;
      border: 0; border-radius: 12px; padding: 9px 16px;
      font-weight: 700; font-size: 13px; cursor: pointer;
    }
    .tags { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 12px; }
    .tag-btn {
      background: #090d16; color: var(--muted);
      border: 1px solid var(--border); border-radius: 999px;
      padding: 5px 12px; font-size: 11px; cursor: pointer;
    }
    .tag-btn.active {
      background: rgba(52,211,153,0.18);
      border-color: var(--accent); color: var(--accent);
    }
    h2.section-title {
      font-size: 15px; color: var(--accent);
      margin: 28px 0 14px;
      border-bottom: 1px solid var(--border);
      padding-bottom: 6px;
    }
    .grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(300px, 1fr));
      gap: 16px;
    }
    .card {
      background: var(--card);
      border: 1px solid var(--border);
      border-radius: 18px;
      overflow: hidden;
      display: flex; flex-direction: column;
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .card-head {
      display: flex; justify-content: space-between; align-items: flex-start; gap: 8px;
      padding: 12px 14px; border-bottom: 1px solid var(--border);
    }
    .card-head h3 { margin: 0; font-size: 14px; display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
    .card-head time { font-size: 11px; color: var(--muted); }
    .likes { font-family: ui-monospace, monospace; font-size: 12px; color: #fb7185; white-space: nowrap; }
    .tag {
      font-size: 10px; font-family: ui-monospace, monospace;
      background: rgba(255,255,255,0.08); color: var(--accent);
      padding: 2px 8px; border-radius: 999px;
    }
    .tag.grad { background: rgba(251,191,36,0.18); color: #fcd34d; }
    .photos { background: #05070c; display: grid; gap: 2px; }
    .photos.multi { grid-template-columns: repeat(2, 1fr); }
    .photos img { width: 100%; height: auto; max-height: 360px; object-fit: cover; display: block; }
    .card-body { padding: 12px 14px; font-size: 13px; }
    .message { margin: 0; color: #e2e8f0; }
    .replies {
      margin-top: 10px; padding-top: 10px;
      border-top: 1px dashed var(--border);
      font-size: 12px; color: #cbd5e1;
      display: grid; gap: 4px;
    }
    .role { color: var(--muted); font-size: 11px; }
    @media print {
      body { background: #fff; color: #0f172a; padding: 0; }
      .hero { background: #f8fafc; border-color: #cbd5e1; }
      .hero h1 { color: #0f172a; }
      .toolbar, .tags { display: none !important; }
      .card { background: #fff; border-color: #cbd5e1; }
      .message { color: #1e293b; }
      .replies { color: #334155; border-color: #cbd5e1; }
      h2.section-title { color: #047857; border-color: #cbd5e1; }
    }
  </style>
</head>
<body>
  <div class="wrap">
    <section class="hero">
      <h1>🎓 ${escapeHtml(graduateName)} — Memory Book</h1>
      <p>${escapeHtml(eventTitle)} • เอกสารความทรงจำแบบออฟไลน์ (เปิดดูได้ตลอดโดยไม่ต้องใช้อินเทอร์เน็ต)</p>
      <div class="stats">
        <span class="stat">โพสต์ทั้งหมด ${entries.length}</span>
        <span class="stat">รูปภาพ ${totalPhotos}</span>
        <span class="stat">ถูกใจ ${totalLikes}</span>
        <span class="stat">ข้อความแชท ${totalReplies}</span>
      </div>
      <div class="toolbar">
        <input id="searchInput" type="text" placeholder="ค้นหาชื่อเพื่อน หรือคำอวยพร..." />
        <button class="btn" onclick="window.print()">🖨️ พิมพ์ / บันทึกเป็น PDF</button>
      </div>
      <div class="tags" id="tagBar">
        <button class="tag-btn active" data-filter="ALL">ทั้งหมด</button>
        ${uniqueTags.map((t) => `<button class="tag-btn" data-filter="${escapeHtml(t)}">${escapeHtml(t)}</button>`).join("")}
      </div>
    </section>

    ${
      graduateEntries.length > 0
        ? `<h2 class="section-title">ภาพจาก ${escapeHtml(graduateName)} (${graduateEntries.length})</h2>
           <section class="grid">${graduateEntries.map(renderCard).join("")}</section>`
        : ""
    }

    <h2 class="section-title">คำอวยพรและภาพร่วมยินดี (${guestEntries.length})</h2>
    <section class="grid">${guestEntries.map(renderCard).join("")}</section>
  </div>

  <script>
    (function() {
      var activeTag = "ALL";
      var searchInput = document.getElementById("searchInput");
      var tagBar = document.getElementById("tagBar");
      var cards = Array.prototype.slice.call(document.querySelectorAll(".card"));

      function applyFilter() {
        var q = (searchInput.value || "").trim().toLowerCase();
        cards.forEach(function(card) {
          var tag = card.getAttribute("data-tag") || "";
          var txt = card.getAttribute("data-search") || "";
          var matchTag = activeTag === "ALL" || tag === activeTag;
          var matchQ = !q || txt.indexOf(q) !== -1;
          card.style.display = matchTag && matchQ ? "" : "none";
        });
      }

      searchInput.addEventListener("input", applyFilter);
      tagBar.addEventListener("click", function(e) {
        var btn = e.target.closest(".tag-btn");
        if (!btn) return;
        activeTag = btn.getAttribute("data-filter") || "ALL";
        Array.prototype.forEach.call(tagBar.querySelectorAll(".tag-btn"), function(b) {
          b.classList.toggle("active", b === btn);
        });
        applyFilter();
      });
    })();
  </script>
</body>
</html>`;
}
