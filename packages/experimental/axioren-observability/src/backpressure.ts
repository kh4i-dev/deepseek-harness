/** Bounded FIFO queue with capacity-gated backpressure for span export. */
export class BoundedQueue<T> {
  private readonly buffer: T[] = []
  private readonly capacity: number
  private readonly onDrop: ((item: T) => void) | undefined
  private disposed = false

  constructor(capacity: number, onDrop?: (item: T) => void) {
    this.capacity = capacity
    this.onDrop = onDrop
  }

  /** Number of buffered items. */
  get size(): number { return this.buffer.length }
  /** Whether no item is buffered. */
  get isEmpty(): boolean { return this.buffer.length === 0 }
  /** Whether the queue is at capacity. */
  get isFull(): boolean { return this.buffer.length >= this.capacity }

  /**
   * Append one item, dropping it when the queue is at capacity.
   * @param item - item to append.
   * @returns whether the item was retained.
   */
  enqueue(item: T): boolean {
    if (this.disposed) return false
    if (this.buffer.length >= this.capacity) {
      this.onDrop?.(item)
      return false
    }
    this.buffer.push(item)
    return true
  }

  /**
   * Remove and return every buffered item in arrival order.
   * @returns the drained items.
   */
  drain(): T[] {
    return this.buffer.splice(0)
  }

  /** Drop buffered items and refuse further enqueues. */
  close(): void {
    this.disposed = true
    this.buffer.length = 0
  }

  /**
   * Copy the first `n` buffered items without draining.
   * @param n - maximum number of items to return.
   * @returns up to `n` buffered items in arrival order.
   */
  peek(n: number): T[] {
    return this.buffer.slice(0, n)
  }

  /**
   * Copy every buffered item in arrival order, without draining.
   * @returns a snapshot of the buffer.
   */
  snapshot(): T[] {
    return [...this.buffer]
  }
}
