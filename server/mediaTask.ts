// The licensed IMDb import and a 1080p render can each use a substantial
// portion of a single small instance. The caller retains its scheduled work
// when the other task is running. No extra process or durable queue is needed.
let running = false
export async function tryMediaTask(work: () => Promise<unknown>) {
  if (running) return false
  running = true
  try {
    await work()
    return true
  } finally {
    running = false
  }
}
