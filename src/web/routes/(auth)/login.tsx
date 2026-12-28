import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { LoaderCircle } from "lucide-react";
import { useState } from "react";
import { Trans, useLingui } from "@lingui/react/macro";
import { errorMessage } from "~/lib/error-message";
import { APP_NAME } from "~/lib/i18n";
import { signIn } from "src/web/lib/auth-client";
import { logOut } from "src/web/lib/log-out";
import { refreshUserData, sessionQueryOptions } from "~/hooks/use-user-data";
import { useQuery } from "@tanstack/react-query";
import { AuthHeader } from "~/components/AuthHeader";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { redirectSearchSchema } from "~/types/types";
import { SocialLogin } from "~/components/SocialLogin";
import { OfflineInlineNote } from "~/components/OfflineIndicator";
import { useIsOnline } from "~/hooks/use-is-online";

export const Route = createFileRoute("/(auth)/login")({
  validateSearch: (search) => redirectSearchSchema.parse(search),
  component: LoginForm,
});

function LoginForm() {
  const { t } = useLingui();
  const { redirectURL } = Route.useRouteContext();
  const navigate = useNavigate();
  const isOnline = useIsOnline();
  const { data: account } = useQuery(sessionQueryOptions());
  const expiredName = account?.expired ? account.user.name : undefined;

  const [isLoading, setIsLoading] = useState(false);
  const [loginError, setLoginError] = useState<string>();
  // Also the `.catch` of each request: the auth client reports the server's
  // refusals through `onError`, but a lost connection rejects the promise.
  const showError = (error: unknown) => {
    setLoginError(errorMessage(error));
    setIsLoading(false);
  };

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isLoading) return;

    const formData = new FormData(e.currentTarget);
    const email = formData.get("email") as string;
    const password = formData.get("password") as string;
    if (!email || !password) return;

    setIsLoading(true);
    setLoginError(undefined);

    signIn.email(
      {
        email,
        password,
      },
      {
        onError: (ctx) => {
          showError(ctx.error);
        },
        onSuccess: async () => {
          // Fetch the user's data (session, favorites, submissions) before
          // redirecting, so the destination renders complete instead of
          // hearts/toolbar icons popping in after arrival.
          await refreshUserData();
          navigate({ href: redirectURL });
        },
      },
    ).catch(showError);
  };

  return (
    <>
      <form onSubmit={handleSubmit}>
        <div className="flex flex-col gap-4">
          <AuthHeader text={t`${APP_NAME} login`} />
          {expiredName && (
            <div className="flex flex-col items-center gap-1 text-center text-sm">
              <p><Trans>Your login has expired. The songbook of {expiredName} is still on this device.</Trans></p>
              <Button
                type="button"
                variant="link"
                size="sm"
                disabled={isLoading || !isOnline}
                onClick={() => void logOut()}
              >
                <Trans>Remove it from this device</Trans>
              </Button>
            </div>
          )}
          <OfflineInlineNote message={t`You’re offline — connect to the internet to log in.`} />
          <div className="flex flex-col gap-5">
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
                placeholder={t`Enter password here`}
                readOnly={isLoading}
                required
              />
              {/* There is no way to send e-mails, so a password can't be reset by a link. */}
              <details className="text-sm text-muted-foreground">
                <summary className="w-fit cursor-pointer text-primary underline underline-offset-2">
                  <Trans>Forgot your password?</Trans>
                </summary>
                <p className="mt-1">
                  <Trans>
                    If your Google or GitHub account has the same email, log in
                    with it below. Otherwise, ask an admin to set a new password
                    for you.
                  </Trans>
                </p>
              </details>
            </div>
            <Button
              type="submit"
              className="w-full text-lg"
              size="lg"
              disabled={isLoading || !isOnline}
            >
              {isLoading && <LoaderCircle className="animate-spin" />}
              {isLoading ? <Trans>Logging in...</Trans> : <Trans>Log in</Trans>}
            </Button>
          </div>
          {loginError && (
            <span role="alert" className="text-destructive text-center text-sm">
              {loginError}
            </span>
          )}
          <SocialLogin
            redirectURL={redirectURL}
            disabled={isLoading || !isOnline}
            onStart={() => {
              setIsLoading(true);
              setLoginError(undefined);
            }}
            onError={showError}
          />
        </div>
      </form>

      <div className="text-center text-sm">
        <Trans>Don’t have an account?</Trans>{" "}
        <Link
          to="/signup"
          search={{ redirect: redirectURL }}
          className="text-primary underline underline-offset-2"
        >
          <Trans>Sign up</Trans>
        </Link>
      </div>
    </>
  );
}
