import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { LoaderCircle } from "lucide-react";
import { useState } from "react";
import { Trans, useLingui } from "@lingui/react/macro";
import { errorMessage } from "~/lib/error-message";
import { APP_NAME } from "~/lib/i18n";
import { logoutUser, signIn } from "src/web/lib/auth-client";
import { refreshUserData, sessionQueryOptions } from "~/hooks/use-user-data";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { AuthHeader } from "~/components/AuthHeader";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { redirectSearchSchema } from "~/types/types";
import GithubIcon from "~/components/ui/github_icon";
import GoogleIcon from "~/components/ui/google_icon";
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
          navigate({ to: redirectURL });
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
                onClick={() => logoutUser().catch((error) => toast.error(errorMessage(error)))}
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
                className="!placeholder:text-muted-foreground/50"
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
              disabled={import.meta.env.DEV || isLoading || !isOnline}
              onClick={() =>
                signIn.social(
                  {
                    provider: "github",
                    callbackURL: redirectURL,
                  },
                  {
                    onRequest: () => {
                      setIsLoading(true);
                      setLoginError(undefined);
                    },
                    onSuccess: async () => {
                      navigate({ to: redirectURL });
                    },
                    onError: (ctx) => {
                      showError(ctx.error);
                    },
                  },
                ).catch(showError)
              }
            >
              <GithubIcon />
              <Trans>Log in with GitHub</Trans>
            </Button>
            <Button
              variant="outline"
              className="w-full"
              type="button"
              disabled={isLoading || !isOnline}
              onClick={() =>
                signIn.social(
                  {
                    provider: "google",
                    callbackURL: redirectURL,
                  },
                  {
                    onRequest: () => {
                      setIsLoading(true);
                      setLoginError(undefined);
                    },
                    onSuccess: async () => {
                      navigate({ to: redirectURL });
                    },
                    onError: (ctx) => {
                      showError(ctx.error);
                    },
                  },
                ).catch(showError)
              }
            >
              <GoogleIcon />
              <Trans>Log in with Google</Trans>
            </Button>
          </div>
        </div>
      </form>

      <div className="text-center text-sm">
        <Trans>Don’t have an account?</Trans>{" "}
        <Link
          to="/signup"
          search={{ redirect: redirectURL }}
          className="underline underline-offset-4"
        >
          <Trans>Sign up</Trans>
        </Link>
      </div>
    </>
  );
}
