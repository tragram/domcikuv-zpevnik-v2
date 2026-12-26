import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { LoaderCircle } from "lucide-react";
import { useState } from "react";
import { Trans, useLingui } from "@lingui/react/macro";
import { errorMessage } from "~/lib/error-message";
import { APP_NAME } from "~/lib/i18n";
import { signIn, signUp } from "src/web/lib/auth-client";
import { refreshUserData } from "~/hooks/use-user-data";
import { AuthHeader } from "~/components/AuthHeader";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { redirectSearchSchema } from "~/types/types";
import GithubIcon from "~/components/ui/github_icon";
import GoogleIcon from "~/components/ui/google_icon";
import { OfflineInlineNote } from "~/components/OfflineIndicator";
import { useIsOnline } from "~/hooks/use-is-online";

export const Route = createFileRoute("/(auth)/signup")({
  validateSearch: (search) => redirectSearchSchema.parse(search),
  component: SignupForm,
});

function SignupForm() {
  const { t } = useLingui();
  const { redirectURL } = Route.useRouteContext();
  const navigate = useNavigate();
  const isOnline = useIsOnline();

  const safeRedirectURL = typeof redirectURL === "string" ? redirectURL : "/";

  const [isLoading, setIsLoading] = useState(false);
  const [signupError, setSignupError] = useState<string>();
  const showError = (error: unknown) => {
    setSignupError(errorMessage(error));
    setIsLoading(false);
  };
  // The auth client returns the server's refusals, but a lost connection rejects.
  const rejected = (error: unknown) => ({ error });

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isLoading) return;

    const formData = new FormData(e.currentTarget);
    const name = formData.get("name") as string;
    const email = formData.get("email") as string;
    const password = formData.get("password") as string;
    const confirmPassword = formData.get("confirm_password") as string;

    if (!name || !email || !password || !confirmPassword) return;

    if (password !== confirmPassword) {
      setSignupError(t`Passwords do not match`);
      return;
    }

    setIsLoading(true);
    setSignupError(undefined);

    const { error } = await signUp.email({
      name,
      email,
      password,
      callbackURL: safeRedirectURL,
    }).catch(rejected);

    if (error) {
      showError(error);
    } else {
      // Fetch the user's data (session, favorites, submissions) before
      // redirecting, so the destination renders complete instead of
      // hearts/toolbar icons popping in after arrival.
      await refreshUserData();
      navigate({ href: safeRedirectURL });
    }
  };

  return (
    <>
      <form onSubmit={handleSubmit}>
        <div className="flex flex-col gap-4">
          <AuthHeader text={t`Sign up for ${APP_NAME}!`} />
          <OfflineInlineNote message={t`You’re offline — connect to the internet to sign up.`} />
          <div className="flex flex-col gap-5">
            <div className="grid gap-2">
              <Label htmlFor="name"><Trans>Name</Trans></Label>
              <Input
                id="name"
                name="name"
                type="text"
                placeholder={t({ message: "John Doe", comment: "Placeholder for a person's full name" })}
                readOnly={isLoading}
                required
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="email"><Trans>Email</Trans></Label>
              <Input
                id="email"
                name="email"
                type="email"
                placeholder="hello@example.com"
                readOnly={isLoading}
                required
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="password"><Trans>Password</Trans></Label>
              <Input
                id="password"
                name="password"
                type="password"
                placeholder={t`Password`}
                readOnly={isLoading}
                required
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="confirm_password"><Trans>Confirm Password</Trans></Label>
              <Input
                id="confirm_password"
                name="confirm_password"
                type="password"
                placeholder={t`Confirm Password`}
                readOnly={isLoading}
                required
              />
            </div>
            <Button
              type="submit"
              className="mt-2 w-full"
              size="lg"
              disabled={isLoading || !isOnline}
            >
              {isLoading && <LoaderCircle className="animate-spin mr-2" />}
              {isLoading ? <Trans>Signing up...</Trans> : <Trans>Sign up</Trans>}
            </Button>
          </div>
          {signupError && (
            <span role="alert" className="text-destructive text-center text-sm">
              {signupError}
            </span>
          )}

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
              disabled={isLoading || !isOnline}
              onClick={async () => {
                setIsLoading(true);
                setSignupError(undefined);
                const { error } = await signIn.social({
                  provider: "github",
                  callbackURL: safeRedirectURL,
                }).catch(rejected);
                if (error) showError(error);
              }}
            >
              <GithubIcon />
              <Trans>Sign up with GitHub</Trans>
            </Button>
            <Button
              variant="outline"
              className="w-full"
              type="button"
              disabled={isLoading || !isOnline}
              onClick={async () => {
                setIsLoading(true);
                setSignupError(undefined);
                const { error } = await signIn.social({
                  provider: "google",
                  callbackURL: safeRedirectURL,
                }).catch(rejected);
                if (error) showError(error);
              }}
            >
              <GoogleIcon />
              <Trans>Sign up with Google</Trans>
            </Button>
          </div>
        </div>
      </form>

      <div className="text-center text-sm">
        <Trans>Already have an account?</Trans>{" "}
        <Link
          to="/login"
          search={{ redirect: redirectURL }}
          className="text-primary underline underline-offset-2"
        >
          <Trans>Log in</Trans>
        </Link>
      </div>
    </>
  );
}
