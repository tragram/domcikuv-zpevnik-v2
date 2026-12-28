import { Trans } from "@lingui/react/macro";
import { signIn } from "src/web/lib/auth-client";
import { Button } from "./ui/button";
import GithubIcon from "./ui/github_icon";
import GoogleIcon from "./ui/google_icon";

interface SocialLoginProps {
  signUp?: boolean;
  redirectURL: string;
  disabled: boolean;
  onStart: () => void;
  onError: (error: unknown) => void;
}

/** The GitHub and Google buttons under the login and sign-up forms. */
export function SocialLogin({ signUp = false, redirectURL, disabled, onStart, onError }: SocialLoginProps) {
  // On success, the auth client leaves for the provider's page.
  const continueWith = async (provider: "github" | "google") => {
    onStart();
    // The auth client returns the server's refusals, but a lost connection rejects.
    const { error } = await signIn
      .social({ provider, callbackURL: redirectURL })
      .catch((error: unknown) => ({ error }));
    if (error) onError(error);
  };

  return (
    <>
      <div className="after:border-border relative text-center text-sm after:absolute after:inset-0 after:top-1/2 after:z-0 after:flex after:items-center after:border-t">
        <span className="bg-background text-muted-foreground relative z-10 px-2">
          <Trans>Or</Trans>
        </span>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Button
          variant="outline"
          className="w-full"
          type="button"
          disabled={import.meta.env.DEV || disabled}
          onClick={() => void continueWith("github")}
        >
          <GithubIcon />
          {signUp ? <Trans>Sign up with GitHub</Trans> : <Trans>Log in with GitHub</Trans>}
        </Button>
        <Button
          variant="outline"
          className="w-full"
          type="button"
          disabled={disabled}
          onClick={() => void continueWith("google")}
        >
          <GoogleIcon />
          {signUp ? <Trans>Sign up with Google</Trans> : <Trans>Log in with Google</Trans>}
        </Button>
      </div>
    </>
  );
}
