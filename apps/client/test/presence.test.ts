import { create } from "@bufbuild/protobuf";
import { MemberSchema } from "@foyer/shared/gen/foyer/member/v1/member_pb";
import { describe, expect, it } from "vitest";
import { memberColours, sizes } from "../src/design/tokens";
import { edgeSpacing, markersOn } from "../src/page/presence";

const sam = "019a8f4e-5c00-7000-8000-000000000002";
const kim = "019a8f4e-5c00-7000-8000-000000000003";
const ali = "019a8f4e-5c00-7000-8000-000000000004";
const members = [
  create(MemberSchema, { id: sam, name: "Sam" }),
  create(MemberSchema, { id: kim, name: "kim" }),
  create(MemberSchema, { id: ali, name: "Ali" }),
];

describe("markersOn", () => {
  it("shows each member where they last pointed, with their initial and colour", () => {
    expect(markersOn([{ memberId: sam, position: { x: 120, y: 340.5 } }], members)).toEqual([
      {
        memberId: sam,
        name: "Sam",
        initial: "S",
        colour: memberColours[0],
        at: { x: 120, y: 340.5 },
        pointing: true,
      },
    ]);
  });

  it("lines up those who haven't pointed along the page's top edge, apart", () => {
    const markers = markersOn(
      [
        { memberId: ali, position: null },
        { memberId: kim, position: { x: 300, y: 400 } },
        { memberId: sam, position: null },
      ],
      members,
    );

    expect(markers.map(({ name, at, pointing }) => ({ name, at, pointing }))).toEqual([
      { name: "Sam", at: { x: edgeSpacing, y: edgeSpacing }, pointing: false },
      { name: "kim", at: { x: 300, y: 400 }, pointing: true },
      {
        name: "Ali",
        at: { x: edgeSpacing * 2 + sizes.person.waiting.width, y: edgeSpacing },
        pointing: false,
      },
    ]);
  });

  it("draws each marker in its member's colour, by when they joined, whoever else is here", () => {
    expect(markersOn([{ memberId: ali, position: null }], members)).toMatchObject([
      { name: "Ali", colour: memberColours[2] },
    ]);
  });

  it("keeps the same order whatever order the household lists members in", () => {
    const here = [
      { memberId: kim, position: null },
      { memberId: sam, position: null },
    ];

    expect(markersOn(here, members)).toEqual(markersOn([...here].reverse(), members));
  });

  it("shows a member the device doesn't know yet with a question mark", () => {
    const stranger = "019a8f4e-5c00-7000-8000-000000000009";

    expect(markersOn([{ memberId: stranger, position: null }], members)).toMatchObject([
      { memberId: stranger, name: "", initial: "?" },
    ]);
  });

  it("shows nobody on a page with nobody else on it", () => {
    expect(markersOn([], members)).toEqual([]);
  });
});
