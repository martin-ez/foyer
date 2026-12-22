import { DurableObject } from "cloudflare:workers";
import { create, fromBinary, toBinary } from "@bufbuild/protobuf";
import type { PictureFile } from "@foyer/shared/documents";
import { PushReplySchema, PushSchema } from "@foyer/shared/gen/foyer/documents/v1/change_pb";
import {
  InkSchema,
  PullReplySchema,
  PullSchema,
} from "@foyer/shared/gen/foyer/documents/v1/row_pb";
import { finds } from "./act";
import { applyChanges } from "./changes";
import { inkOf, keepDrawing } from "./ink";
import { migrate } from "./migrations";
import {
  erasePictures,
  keepPicture,
  type PictureUpload,
  pictureFile,
  type Uploaded,
} from "./pictures";
import { erase } from "./places";
import { pullRows } from "./rows";
import { join, nextSeq } from "./spaces";

const day = 24 * 60 * 60 * 1000;

/** The new app's store: the household's items, lines and spaces, with its own SQLite storage, which
 *  today's app never touches. Its callers check who's signed in, and say which member it's for. */
export class Documents extends DurableObject<Env> {
  readonly #sql: SqlStorage;

  constructor(ctx: DurableObjectState, bindings: Env) {
    super(ctx, bindings);
    migrate(ctx.storage);
    this.#sql = ctx.storage.sql;
  }

  /** Adds a member, with a colour, their Inbox and a private space, or takes the new name of one
   *  who's here already. */
  join(member: { id: string; name: string }): void {
    this.ctx.storage.transactionSync(() => join(this.#sql, member, Date.now()));
  }

  /** Applies a member's changes, an encoded `Push`, and answers with an encoded `PushReply`. */
  async push(memberId: string, push: Uint8Array): Promise<Uint8Array> {
    this.#check(memberId);
    const { changes } = fromBinary(PushSchema, push);
    const results = applyChanges(this.ctx.storage, memberId, changes, Date.now());
    await this.#eraseLater();
    return toBinary(PushReplySchema, create(PushReplySchema, { results }));
  }

  /** Answers a member's encoded `Pull` with an encoded `PullReply`. */
  pull(memberId: string, pull: Uint8Array): Uint8Array {
    this.#check(memberId);
    const { cursor, spaceId } = fromBinary(PullSchema, pull);
    const reply = pullRows(this.#sql, memberId, { cursor: Number(cursor), spaceId });
    return toBinary(PullReplySchema, reply);
  }

  /** The ink stored in an item's document, as an encoded `Ink`: none for one the member can't see. */
  ink(memberId: string, itemId: string): Uint8Array {
    this.#check(memberId);
    return toBinary(InkSchema, inkOf(this.#sql, memberId, itemId));
  }

  /** Stores the drawings and strokes of an encoded `Ink`, as moving today's ink here does. */
  keepInk(ink: Uint8Array): void {
    const { drawings, strokes } = fromBinary(InkSchema, ink);
    this.ctx.storage.transactionSync(() => {
      const seq = nextSeq(this.#sql);
      for (const drawing of drawings) {
        const own = strokes.filter(({ drawingId }) => drawingId === drawing.id);
        keepDrawing(this.#sql, drawing, own, seq);
      }
    });
  }

  /** Keeps a picture's files for a member. */
  async keepPicture(memberId: string, upload: PictureUpload): Promise<Uploaded> {
    this.#check(memberId);
    const uploaded = keepPicture(this.#sql, memberId, upload, Date.now());
    await this.#eraseLater();
    return uploaded;
  }

  /** One of a picture's files, or null for a member who sees no line that shows it. */
  picture(memberId: string, pictureId: string, file: PictureFile): Uint8Array | null {
    this.#check(memberId);
    return pictureFile(this.#sql, memberId, pictureId, file);
  }

  /** Erases what was deleted long enough ago, once a day while there's anything to erase later. */
  override async alarm(): Promise<void> {
    this.ctx.storage.transactionSync(() => {
      erase(this.#sql, Date.now());
      erasePictures(this.#sql, Date.now());
    });
    await this.#eraseLater();
  }

  async #eraseLater(): Promise<void> {
    const waiting = finds(
      this.#sql,
      `SELECT 1 FROM items WHERE deleted_at IS NOT NULL
       UNION ALL SELECT 1 FROM lines WHERE deleted_at IS NOT NULL
       UNION ALL SELECT 1 FROM pictures`,
    );
    if (waiting && (await this.ctx.storage.getAlarm()) === null) {
      await this.ctx.storage.setAlarm(Date.now() + day);
    }
  }

  #check(memberId: string): void {
    if (!finds(this.#sql, "SELECT 1 FROM members WHERE id = ?", memberId)) {
      throw new Error("There's no such member.");
    }
  }
}
