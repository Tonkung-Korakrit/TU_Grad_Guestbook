import type { Metadata } from "next";
import {
  getActiveRelationTagsList,
  getEventAnnouncement,
  getSingleVisibleEntry,
  getVisibleGuestbookPage,
} from "@/lib/guestbookQueries";
import { HomePageClient } from "@/components/gallery/HomePageClient";

export const dynamic = "force-dynamic";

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

  if (!photoId || !UUID_REGEX.test(photoId)) {
    return {
      title: `${eventTitle} | ${graduateName}`,
    };
  }

  const data = await getSingleVisibleEntry(photoId);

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

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ photo?: string | string[] }>;
}) {
  const resolved = await searchParams;
  const rawPhoto = resolved?.photo;
  const photoId = Array.isArray(rawPhoto) ? rawPhoto[0] : rawPhoto;
  const validPhotoId =
    photoId && UUID_REGEX.test(photoId) ? photoId : undefined;

  const [
    initialPage,
    initialRelationTags,
    initialSharedEntry,
    initialAnnouncement,
  ] = await Promise.all([
    getVisibleGuestbookPage({ offset: 0, limit: 12 }),
    getActiveRelationTagsList(),
    validPhotoId ? getSingleVisibleEntry(validPhotoId) : Promise.resolve(null),
    getEventAnnouncement(),
  ]);

  return (
    <HomePageClient
      initialEntries={initialPage ? initialPage.entries : null}
      initialCount={initialPage?.count}
      initialRelationTags={initialRelationTags}
      initialSharedEntry={initialSharedEntry}
      initialAnnouncement={initialAnnouncement}
    />
  );
}
