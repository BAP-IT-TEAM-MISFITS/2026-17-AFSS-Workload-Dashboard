import { Storage } from "@google-cloud/storage";

let _storage: Storage | null = null;

function getClient(): { storage: Storage; bucket: string } | null {
  if (process.env.AFSS_LOCAL_ONLY === "1") return null;
  const bucket = process.env.GCS_BUCKET;
  if (!bucket) return null;
  if (!_storage) _storage = new Storage();
  return { storage: _storage, bucket };
}

export async function gcsRead(key: string): Promise<string | null> {
  const client = getClient();
  if (!client) return null;
  try {
    const [contents] = await client.storage.bucket(client.bucket).file(key).download();
    return contents.toString("utf-8");
  } catch {
    return null;
  }
}

export async function gcsWrite(key: string, data: string): Promise<boolean> {
  const client = getClient();
  if (!client) return false;
  try {
    await client.storage.bucket(client.bucket).file(key).save(data, {
      contentType: "application/json",
      resumable: false,
    });
    return true;
  } catch {
    return false;
  }
}

export async function gcsDelete(key: string): Promise<boolean> {
  const client = getClient();
  if (!client) return false;
  try {
    await client.storage.bucket(client.bucket).file(key).delete({ ignoreNotFound: true });
    return true;
  } catch {
    return false;
  }
}

export function gcsEnabled(): boolean {
  return getClient() !== null;
}

// Object names under a prefix. Throws on failure so callers never mistake an
// outage for "no history".
export async function gcsList(prefix: string): Promise<string[]> {
  const client = getClient();
  if (!client) return [];
  const [files] = await client.storage.bucket(client.bucket).getFiles({ prefix });
  return files.map(file => file.name);
}

// Strict read: null only when the object does not exist.
export async function gcsReadStrict(key: string): Promise<string | null> {
  const client = getClient();
  if (!client) return null;
  const file = client.storage.bucket(client.bucket).file(key);
  const [exists] = await file.exists();
  if (!exists) return null;
  const [contents] = await file.download();
  return contents.toString("utf-8");
}
