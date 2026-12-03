import { writeFileSync } from 'node:fs';
import { Worker } from 'node:worker_threads';

// The process pdf.ts forks for one PDF read. pdf-worker reads the file in a thread, and this thread watches the whole process's memory, as pdf.js decodes on the thread it runs on and keeps what it decodes outside the JS heap, where resourceLimits do not reach (review of MCP gaps 2: a 1 MB PDF grew the API to 5 GB and kept it). Past RSS_MB this process ends, and its memory goes back with it. Plain TypeScript and no relative import, so Node runs it from the source under vitest.
// ponytail: 512 MB fits a 300 dpi A4 colour scan (about 410 MB measured); a 600 dpi one (about 970 MB) ends here and falls back to the poster. Raise it, or pass pdf.js maxImageSize, if bigger scans matter.
const RSS_MB = 512;
const HEAP_MB = 256;

// On Linux the kernel's OOM killer takes this process first, never the API.
try {
  writeFileSync('/proc/self/oom_score_adj', '1000');
} catch {
  // not Linux
}

const end = () => process.exit(1);
const worker = new Worker(
  new URL(import.meta.url.endsWith('.ts') ? './pdf-worker.ts' : './pdf-worker.js', import.meta.url),
  {
    workerData: JSON.parse(process.argv[2] ?? '{}') as unknown,
    resourceLimits: { maxOldGenerationSizeMb: HEAP_MB },
    stdout: true,
    stderr: true,
  },
);
const watch = setInterval(() => {
  if (process.memoryUsage.rss() > RSS_MB * 1e6) end();
}, 20);
worker.once('message', (read: unknown) => {
  // The worker ends once it has posted, and a busy API drains the channel slowly: only the finished send ends this process now, or the read would arrive cut and count as none.
  clearInterval(watch);
  worker.off('exit', end);
  process.send?.(read, () => process.exit(0));
});
worker.once('error', end);
worker.once('exit', end);
// The API went away: nobody waits for this read.
process.once('disconnect', end);
