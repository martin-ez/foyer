import { fromBinary } from "@bufbuild/protobuf";
import { timestampMs } from "@bufbuild/protobuf/wkt";
import { type Change, ChangeSchema } from "@foyer/shared/gen/foyer/sync/v1/sync_pb";
import type { KeptNotSent, NotSent } from "../documents/not-sent/not-sent";
import type { KeptChange, UnsentChanges } from "../sync/household-sync";

type Action = { words: string; changes: Change[]; kept: KeptChange[] };

/** The changes a member made in today's app that this device never sent, as the new app lists them:
 *  one for each thing they did, and only one for the same thing done several times in a row. */
export function neverSent(unsent: UnsentChanges): KeptNotSent {
  const keptOf = new Map<string, KeptChange[]>();
  return {
    async load() {
      const listed: NotSent[] = [];
      keptOf.clear();
      for (const { words, changes, kept } of actionsIn(await unsent.load())) {
        const at = Math.max(...changes.map((change) => (change.at ? timestampMs(change.at) : 0)));
        const last = listed.at(-1);
        if (last?.words === words) {
          last.times += 1;
          last.at = at;
          keptOf.get(last.id)?.push(...kept);
          continue;
        }
        const [{ changeId: id }] = kept as [KeptChange];
        listed.push({ id, words, times: 1, at });
        keptOf.set(id, [...kept]);
      }
      return listed;
    },
    forget: (id) => unsent.forget((keptOf.get(id) ?? []).map(({ changeId }) => changeId)),
    keepAgain: (id) => unsent.keep(keptOf.get(id) ?? []),
  };
}

function actionsIn(all: KeptChange[]): Action[] {
  const actions: (Action & { id: string })[] = [];
  for (const kept of all) {
    const change = fromBinary(ChangeSchema, kept.encoded);
    const id = change.actionId || change.changeId;
    const words = kept.describe.charAt(0).toUpperCase() + kept.describe.slice(1);
    const last = actions.at(-1);
    const isOnItsPage = change.change.case !== "pageCreate" && last && onlyMadeAPage(last);
    const goesWithLast = last && (last.id === id || (last.words === words && isOnItsPage));
    if (!goesWithLast) actions.push({ id, words, changes: [change], kept: [kept] });
    else {
      last.id = id;
      last.changes.push(change);
      last.kept.push(kept);
    }
  }
  return actions;
}

function onlyMadeAPage({ changes }: Action): boolean {
  return changes.every(({ change }) => change.case === "pageCreate");
}
