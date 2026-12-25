import {
  create,
  type DescMessage,
  type DescMethod,
  type DescMethodUnary,
  type DescService,
  fromBinary,
  type MessageInitShape,
  type MessageShape,
  toBinary,
} from "@bufbuild/protobuf";
import { Code, ConnectError, type ServiceImpl } from "@connectrpc/connect";
import { Refusal } from "../act";
import type { ConnectionActions } from "../connection-actions";
import type { Acting } from "../connections";
import type { Listing, OtherCalendarsProblem } from "../google/other-calendars";
import type { MemberView } from "../member-view";
import type { PictureUpload, Uploaded } from "../pictures";
import type { SearchFor, Searching } from "../search/searching";
import { actWithKey } from "./acting";

/** What the household answers a program with: who it acts for, what they can see, what the program
 *  does there, and what takes more than reading that. */
export type Answering = Acting & {
  view: MemberView;
  actions: ConnectionActions;
  search: (asked: SearchFor) => Promise<Searching>;
  google: GoogleOfMember;
  keepPicture: (upload: PictureUpload) => Uploaded;
  /** The origin of the household's address, such as "https://foyer.example". */
  origin: string;
};

/** What the household does in the member's Google account. */
export type GoogleOfMember = {
  addressToConnect: () => Promise<string | { refused: string }>;
  turnOff: () => Promise<void>;
  listCalendars: () => Promise<Listing[] | OtherCalendarsProblem>;
  showCalendar: (googleCalendarId: string) => Promise<{ id: string } | OtherCalendarsProblem>;
  hideCalendar: (otherCalendarId: string) => Promise<void>;
  showInMonth: (shown: boolean) => Promise<void>;
};

/** What became of a call: its encoded answer, or why it's refused, with the code it fails with. */
export type Answered = { is: "answered"; answer: Uint8Array } | Refused;

type Refused = { is: "refused"; code: Code; why: string };

/** Why the household refuses a program's call, as sentences for whoever runs it. */
export class CallRefusal extends Error {
  readonly code: Code;

  constructor(code: Code, why: string) {
    super(why);
    this.code = code;
  }
}

type AnswerTo<Method> =
  Method extends DescMethodUnary<infer Input, infer Output>
    ? (
        request: MessageShape<Input>,
        asked: Answering,
      ) => MessageInitShape<Output> | Promise<MessageInitShape<Output>>
    : never;

/** How the household answers each of a service's calls. */
export type Answers<Service extends DescService> = {
  [Name in keyof Service["method"]]: AnswerTo<Service["method"][Name]>;
};

/** A call the household answers: how its messages are written, and what answers it. */
export type AnswerableCall = {
  method: DescMethod;
  answer: (
    request: never,
    asked: Answering,
  ) => MessageInitShape<DescMessage> | Promise<MessageInitShape<DescMessage>>;
};

/** Each of a service's calls that `answers` has an answer to, by its path. */
export function callsOf<Service extends DescService>(
  service: Service,
  answers: Partial<Answers<Service>>,
): [path: string, AnswerableCall][] {
  return service.methods.flatMap((method): [string, AnswerableCall][] => {
    const answer = answers[method.localName] as AnswerableCall["answer"] | undefined;
    return answer ? [[pathOf(method), { method, answer }]] : [];
  });
}

/** Answers an encoded call. */
export async function answerCall(
  { method, answer }: AnswerableCall,
  request: Uint8Array,
  asked: Answering,
): Promise<Answered> {
  try {
    const made = await answer(fromBinary(method.input, request) as never, asked);
    return { is: "answered", answer: toBinary(method.output, create(method.output, made)) };
  } catch (error) {
    if (error instanceof CallRefusal) {
      return { is: "refused", code: error.code, why: error.message };
    }
    if (error instanceof Refusal) {
      return { is: "refused", code: Code.FailedPrecondition, why: error.message };
    }
    throw error;
  }
}

/** A service whose every call the household answers, as the member that the call's key acts for. */
export function answeredByHousehold<Service extends DescService>(
  service: Service,
): ServiceImpl<Service> {
  const calls = service.methods.map((method) => [
    method.localName,
    async (request: MessageShape<DescMessage>, context: Parameters<typeof actWithKey>[0]) => {
      const encoded = toBinary(method.input, request);
      const answered = await actWithKey(context, (store, key) =>
        store.answerProgram(key, {
          path: pathOf(method),
          request: encoded,
          origin: new URL(context.url).origin,
        }),
      );
      if (answered.is === "refused") throw new ConnectError(answered.why, answered.code);
      return fromBinary(method.output, answered.answer);
    },
  ]);
  return Object.fromEntries(calls) as ServiceImpl<Service>;
}

function pathOf(method: DescMethod): string {
  return `${method.parent.typeName}/${method.name}`;
}
