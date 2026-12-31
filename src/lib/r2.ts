import { S3Client, DeleteObjectCommand } from "@aws-sdk/client-s3";

let r2Client: S3Client | null = null;

export function isR2Configured(): boolean {
  return Boolean(
    process.env.R2_ACCOUNT_ID &&
      process.env.R2_ACCESS_KEY_ID &&
      process.env.R2_SECRET_ACCESS_KEY &&
      process.env.R2_BUCKET_NAME &&
      process.env.R2_PUBLIC_URL &&
      !process.env.R2_ACCOUNT_ID.includes("your-cloudflare-account-id")
  );
}

export function getR2Client(): S3Client {
  if (!isR2Configured()) {
    throw new Error("Cloudflare R2 environment variables are not configured.");
  }

  if (!r2Client) {
    r2Client = new S3Client({
      region: "auto",
      endpoint: `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
      credentials: {
        accessKeyId: process.env.R2_ACCESS_KEY_ID!,
        secretAccessKey: process.env.R2_SECRET_ACCESS_KEY!,
      },
      // Prevent AWS SDK v3 from injecting x-amz-checksum-crc32=AAAAAA== into R2 presigned PUT URLs
      requestChecksumCalculation: "WHEN_REQUIRED",
      responseChecksumValidation: "WHEN_REQUIRED",
    });
  }

  return r2Client;
}

export function getR2BucketName(): string {
  const bucket = process.env.R2_BUCKET_NAME;
  if (!bucket) throw new Error("R2_BUCKET_NAME is not configured.");
  return bucket;
}

export function getR2PublicUrl(storageKey: string): string {
  const baseUrl = (process.env.R2_PUBLIC_URL || "").replace(/\/+$/, "");
  return `${baseUrl}/${storageKey}`;
}

export async function deleteR2Object(storageKey: string): Promise<void> {
  if (!storageKey || !isR2Configured()) return;
  const client = getR2Client();
  await client.send(
    new DeleteObjectCommand({
      Bucket: getR2BucketName(),
      Key: storageKey,
    })
  );
}
