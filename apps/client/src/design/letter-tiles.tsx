import { useDesign } from "./design";
import { Path } from "./drawing";

const big = {
  tile: "M4.250 2.270L10.660 1.600A2.980 2.980 0 0 1 13.930 4.250L14.600 10.660A2.980 2.980 0 0 1 11.950 13.930L5.540 14.600A2.980 2.980 0 0 1 2.270 11.950L1.600 5.540A2.980 2.980 0 0 1 4.250 2.270z",
  letter: "M5.340 12.130L7.710 4.400L11.640 11.470M6.250 9.610L10.220 9.190",
};
const little = {
  tile: "M14.940 12.080L19.600 12.570A2.160 2.160 0 0 1 21.520 14.940L21.030 19.600A2.160 2.160 0 0 1 18.660 21.520L14 21.030A2.160 2.160 0 0 1 12.080 18.660L12.570 14A2.160 2.160 0 0 1 14.940 12.080z",
  letter: "M14.230 19.240L17.080 14.110L18.810 19.730M15.260 17.590L18.140 17.900",
};

/** The tile of a letter handed down to a little one, in a drawing of 24 by 24. */
export function HandedTiles() {
  const { colours } = useDesign();
  const outline = { stroke: colours.ink, strokeWidth: 1.15 };
  return (
    <>
      <Path d={big.tile} fill={colours.hues.teal.own} {...outline} />
      <Path d={big.letter} stroke={colours.onHandedFrom} strokeWidth={1.25} />
      <Path d={little.tile} fill={colours.handedDown} {...outline} />
      <Path d={little.letter} stroke={colours.onHandedDown} strokeWidth={1.25} />
    </>
  );
}
