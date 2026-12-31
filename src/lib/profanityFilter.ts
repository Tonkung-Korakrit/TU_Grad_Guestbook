const EN_PROFANITY = [
  "fuck",
  "fucker",
  "fucking",
  "motherfucker",
  "shit",
  "bullshit",
  "bitch",
  "asshole",
  "bastard",
  "dick",
  "cock",
  "pussy",
  "cunt",
  "whore",
  "slut",
  "stfu",
  "wtf",
  "dickhead",
];

// Romanized Thai (karaoke) profanity, avoiding benign English words
const TH_KARAOKE_PROFANITY = [
  "kuy",
  "kuay",
  "khuay",
  "hee",
  "hia",
  "heeya",
  "heea",
  "yed",
  "aisus",
  "aisat",
  "isas",
  "isus",
  "isad",
  "edok",
  "idok",
  "dokthong",
  "kahree",
  "karee",
  "ngian",
  "taed",
  "chibhai",
  "janrai",
  "rayam",
  "maeng",
  "aikwai",
  "ikwai",
  "pakma",
];

// Carefully chosen Thai profanity / insults avoiding common benign substrings
const TH_PROFANITY = [
  "ควย",
  "เหี้ย",
  "เชี่ย",
  "เย็ด",
  "ไอ้สัส",
  "อีสัส",
  "สัส",
  "สัด",
  "อีดอก",
  "ดอกทอง",
  "กะหรี่",
  "กระหรี่",
  "เงี่ยน",
  "แตด",
  "หน้าหี",
  "หีแตด",
  "จัญไร",
  "ระยำ",
  "สถุล",
  "ตอแหล",
  "ชิบหาย",
  "ฉิบหาย",
  "ส้นตีน",
  "ไอ้เวร",
  "อีเวร",
  "แม่ง",
  "พ่อง",
  "ไอ้ควาย",
  "อีควาย",
  "ปากหมา",
];

function collapseRepeatedChars(text: string): string {
  return text.replace(/(.)\1{2,}/g, "$1");
}

function normalizeEnglish(text: string): string {
  return collapseRepeatedChars(text.toLowerCase())
    .replace(/@/g, "a")
    .replace(/0/g, "o")
    .replace(/1/g, "i")
    .replace(/3/g, "e")
    .replace(/\$/g, "s");
}

function normalizeThai(text: string): string {
  return collapseRepeatedChars(
    text
      .toLowerCase()
      // Remove zero-width & spacing tricks inserted between Thai letters
      .replace(/[\u200B-\u200D\uFEFF]/g, "")
      .replace(/\s+/g, "")
  );
}

export function containsProfanity(text?: string | null): boolean {
  if (!text || !text.trim()) return false;

  const enNorm = normalizeEnglish(text);
  for (const word of [...EN_PROFANITY, ...TH_KARAOKE_PROFANITY]) {
    const regex = new RegExp(`\\b${word}\\b`, "i");
    if (regex.test(enNorm)) return true;
  }

  const thNorm = normalizeThai(text);
  for (const word of TH_PROFANITY) {
    if (thNorm.includes(word)) return true;
  }

  // Standalone "หี" check (avoid matching benign words like หีบ, หนี, สี)
  const rawLower = text.toLowerCase();
  if (/(?:^|[\s.,!?])หี(?:$|[\s.,!?])/i.test(rawLower)) {
    return true;
  }

  return false;
}

export function validateGuestbookContent(fields: {
  guestName: string;
  relationTag?: string | null;
  message?: string | null;
}): string | null {
  if (containsProfanity(fields.guestName)) {
    return "กรุณาใช้ชื่อหรือชื่อเล่นที่สุภาพ";
  }
  if (containsProfanity(fields.relationTag)) {
    return "กรุณาระบุความสัมพันธ์ด้วยถ้อยคำที่สุภาพ";
  }
  if (containsProfanity(fields.message)) {
    return "กรุณาใช้ถ้อยคำที่สุภาพในข้อความอวยพร";
  }
  return null;
}
