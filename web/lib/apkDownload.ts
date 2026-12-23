// Downloads the APK inside the page and checks it before it is saved.
//
// Chrome on Android splits a big download into parallel parts when the server
// allows partial downloads, which Vercel always does. On a weak connection
// it has saved Lizen APKs with whole stretches of zeros where parts never
// arrived (every download on a TECNO, 1.2.6 to 1.2.8), and Android then
// refuses to install them. A fetch from the page is a single stream; if the
// connection breaks it carries on from the last byte it got, and the file
// must match the size and SHA-256 in latest.json before the browser saves it.

export const APK_TYPE = 'application/vnd.android.package-archive';

export interface Progress {
  received: number;
  total: number;
}

class Fatal extends Error {}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function sha256Hex(data: Uint8Array<ArrayBuffer>) {
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

// The whole file into one buffer of the expected size. A dropped connection
// is resumed with a range request; it gives up after 6 tries in a row that
// bring no new bytes.
async function fetchWhole(url: string, size: number, onProgress: (p: Progress) => void) {
  const buffer = new Uint8Array(size);
  let received = 0;
  let stalls = 0;
  while (received < size) {
    if (stalls > 0) {
      if (stalls > 6) throw new Error('The connection kept dropping.');
      await sleep(Math.min(10_000, 1500 * stalls));
    }
    const before = received;
    try {
      const res = await fetch(url, { cache: 'no-store', headers: received ? { Range: `bytes=${received}-` } : undefined });
      if (res.status >= 400 && res.status < 500) throw new Fatal(`The server answered ${res.status}. Refresh the page and try again.`);
      if (!res.ok) throw new Error(`The server answered ${res.status}.`);
      // Asked to resume but got the whole file again: start from zero.
      if (received && res.status !== 206) received = 0;
      const put = (chunk: Uint8Array) => {
        if (received + chunk.length > size) throw new Fatal('The file on the server changed. Refresh the page and try again.');
        buffer.set(chunk, received);
        received += chunk.length;
        onProgress({ received, total: size });
      };
      if (!res.body) {
        put(new Uint8Array(await res.arrayBuffer()));
      } else {
        const reader = res.body.getReader();
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          put(value);
        }
      }
    } catch (err) {
      if (err instanceof Fatal) throw err;
      // Network error: resume below.
    }
    stalls = received > before ? 0 : stalls + 1;
  }
  return buffer;
}

/** Downloads and checks the APK; tries once more from scratch if it arrives damaged. */
export async function downloadChecked(url: string, size: number, sha256: string | undefined, onProgress: (p: Progress) => void) {
  for (let pass = 1; pass <= 2; pass++) {
    const data = await fetchWhole(url, size, onProgress);
    if (!sha256 || (await sha256Hex(data)) === sha256.toLowerCase()) return new Blob([data], { type: APK_TYPE });
  }
  throw new Error('The file arrived damaged twice.');
}
