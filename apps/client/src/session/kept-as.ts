/** The name the iPad keeps something under. A trial's build, which calls a preview, keeps everything
 *  under names of its own, so that no build that calls the household ever finds or sends it. */
export function keptAs(name: string): string {
  return process.env.EXPO_PUBLIC_IPAD_TRIAL ? `trial-${name}` : name;
}
