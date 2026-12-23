/** The person's own changes on screen, for the reads that began before them (live updates design, "As built": a read that began before the person's own action never paints over it). A change is held while its write is on its way (`add`), and from its save (`saved`) until a read that began after the save answers; a refused one is dropped. A read takes `mark()` as it begins; when it answers, `since(mark)` names what its answer cannot hold yet, oldest first, which the store puts back on top of the answer, or drops the answer for. */
export class OwnChanges<T> {
  private saves = 0;
  private held: { change: T; at: number | null }[] = [];

  /** Shown now, its write on its way. */
  add(change: T): void {
    this.held.push({ change, at: null });
  }

  /** Its write was saved (held from now if it was not added): a read that begins from now holds it. */
  saved(change: T): void {
    const at = ++this.saves;
    const held = this.held.find((each) => each.change === change);
    if (held) held.at = at;
    else this.held.push({ change, at });
  }

  /** Its write was refused, or an answer shows it is out of date: no read puts it back. */
  drop(change: T): void {
    this.held = this.held.filter((each) => each.change !== change);
  }

  /** Where a read begins. */
  mark(): number {
    return this.saves;
  }

  /** What a read that began at `mark` cannot hold yet, oldest first: the changes on their way and those saved after it began. Those saved before it are forgotten, as every later read holds them too. */
  since(mark: number): T[] {
    this.held = this.held.filter((each) => each.at === null || each.at > mark);
    return this.held.map((each) => each.change);
  }

  /** As `since`, forgetting nothing: for reads that answer in any order (the backlog's full reads, an early end's and a group's), where one answering says nothing of what the others on their way hold. */
  after(mark: number): T[] {
    return this.held
      .filter((each) => each.at === null || each.at > mark)
      .map((each) => each.change);
  }
}
