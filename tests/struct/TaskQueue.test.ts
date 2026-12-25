import { describe, expect, it } from "vitest";
import { TaskQueue } from "@/struct/TaskQueue";

describe("TaskQueue", () => {
  it("hasPendingPlayTask is false when only the running play task exists", async () => {
    const taskQueue = new TaskQueue();
    await taskQueue.queuing(true);

    // The running task must not count as pending for itself: DisTube#play
    // checks this in its finally, where its own play task is still queued.
    expect(taskQueue.hasPlayTask).toBe(true);
    expect(taskQueue.hasPendingPlayTask).toBe(false);
  });

  it("hasPendingPlayTask is true when another play task is queued behind the running one", async () => {
    const taskQueue = new TaskQueue();
    await taskQueue.queuing(true);
    void taskQueue.queuing(true);

    expect(taskQueue.hasPendingPlayTask).toBe(true);
  });

  it("hasPendingPlayTask ignores non-play tasks queued behind the running one", async () => {
    const taskQueue = new TaskQueue();
    await taskQueue.queuing(true);
    void taskQueue.queuing();

    expect(taskQueue.hasPendingPlayTask).toBe(false);
  });

  it("hasPendingPlayTask tracks the queue as tasks resolve", async () => {
    const taskQueue = new TaskQueue();
    await taskQueue.queuing(true);
    void taskQueue.queuing(true);
    expect(taskQueue.hasPendingPlayTask).toBe(true);

    taskQueue.resolve();
    // The second play task is now the running task, nothing is behind it.
    expect(taskQueue.hasPendingPlayTask).toBe(false);
    expect(taskQueue.hasPlayTask).toBe(true);
  });
});
