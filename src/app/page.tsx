import type { Metadata } from "next";
import { getSupabaseClient, isSupabaseConfigured } from "@/lib/supabase";
import { HomePageClient } from "@/components/gallery/HomePageClient";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<{ photo?: string | string[] }>;
}): Promise<Metadata> {
  const resolved = await searchParams;
  const rawPhoto = resolved?.photo;
  const photoId = Array.isArray(rawPhoto) ? rawPhoto[0] : rawPhoto;

  const graduateName = process.env.NEXT_PUBLIC_GRADUATE_NAME || "CS Graduate";
  const eventTitle =
    process.env.NEXT_PUBLIC_EVENT_TITLE || "Graduation Interactive Guestbook";

  if (!photoId || !UUID_REGEX.test(photoId) || !isSupabaseConfigured()) {
    return {
      title: `${eventTitle} | ${graduateName}`,
    };
  }

  const supabase = getSupabaseClient();
  if (!supabase) {
    return {
      title: `${eventTitle} | ${graduateName}`,
    };
  }

  const { data } = await supabase
    .from("guestbook_entries")
    .select("guest_name, relation_tag, message, thumb_image_url")
    .eq("id", photoId)
    .eq("is_visible", true)
    .single();

  if (!data) {
    return {
      title: `${eventTitle} | ${graduateName}`,
    };
  }

  const title = `${data.guest_name} อวยพร ${graduateName} | ${eventTitle}`;
  const description = data.message
    ? `"${data.message}" — ${data.guest_name}${
        data.relation_tag ? ` (${data.relation_tag})` : ""
      }`
    : `ภาพถ่ายร่วมยินดีจาก ${data.guest_name} ในงานรับปริญญา ${graduateName}`;

  const images = data.thumb_image_url ? [{ url: data.thumb_image_url }] : [];

  return {
    title,
    description,
    openGraph: {
      title,
      description,
      type: "article",
      images,
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: data.thumb_image_url ? [data.thumb_image_url] : undefined,
    },
  };
}

export default function HomePage() {
  return <HomePageClient />;
}
