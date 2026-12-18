import { GoogleCalendarProvider } from "../../calendar/google-calendar-views";
import { OpenedPicturesProvider } from "../../page/opened-picture";
import { CheckingSession, SessionUnreachable, SignIn } from "../../session/session-screens";
import { useSession } from "../../session/use-session";
import { AppShell } from "../../shell/app-shell";
import { HouseholdProvider } from "../../shell/household";
import { useOpenings } from "../../shell/openings";
import { SheetsProvider } from "../../shell/sheets";
import { TickingProvider } from "../../tasks/ticking";
import { AllDoneProvider } from "../../today/all-done-note";

/** The household's views for the signed-in member, or the way to sign in. */
export default function HouseholdLayout() {
  const { session, check, sessionEnded, anotherMember, signIn, signInWithoutGoogle, signOut } =
    useSession();
  useOpenings();

  switch (session.status) {
    case "checking":
      return <CheckingSession />;
    case "unreachable":
      return <SessionUnreachable problem={session.problem} onRetry={check} />;
    case "signed-out":
      return (
        <SignIn
          problem={session.problem}
          onSignIn={signIn}
          onSignInWithoutGoogle={signInWithoutGoogle}
        />
      );
    case "signed-in":
      return (
        <HouseholdProvider
          key={session.member.id}
          member={session.member}
          onSignOut={signOut}
          onSignedOut={sessionEnded}
          onAnotherMember={anotherMember}
        >
          <GoogleCalendarProvider>
            <SheetsProvider>
              <OpenedPicturesProvider>
                <TickingProvider>
                  <AllDoneProvider>
                    <AppShell />
                  </AllDoneProvider>
                </TickingProvider>
              </OpenedPicturesProvider>
            </SheetsProvider>
          </GoogleCalendarProvider>
        </HouseholdProvider>
      );
  }
}
