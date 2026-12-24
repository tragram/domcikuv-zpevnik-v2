import { useQueryClient } from "@tanstack/react-query";
import { createFileRoute, redirect, useRouter } from "@tanstack/react-router";
import {
  BookOpen,
  Camera,
  Copy,
  LogOut,
  QrCode,
  Save,
  User,
} from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { ChangeEvent, useRef, useState } from "react";
import { toast } from "sonner";
import { Trans, useLingui } from "@lingui/react/macro";
import { logoutUser } from "src/web/lib/auth-client";
import type { ProfileUpdateData } from "src/lib/contracts/users";
import { AvatarWithFallback } from "~/components/ui/avatar";
import { Button } from "~/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "~/components/ui/card";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "~/components/ui/popover";
import { Separator } from "~/components/ui/separator";
import { Switch } from "~/components/ui/switch";
import { useIsOnline } from "~/hooks/use-is-online";
import { redirectSearchSchema } from "~/types/types";
import { ApiException, handleApiResponse } from "src/lib/contracts/jsend";
import { errorMessage } from "~/lib/error-message";
import { cn } from "~/lib/utils";
type ProfileUpdateResponse = {
  status: string;
  data: ProfileUpdateData;
  imageUrl?: string;
};

import { UserData } from "src/web/hooks/use-user-data";
import { localizedNicknameError as nicknameError } from "~/lib/nickname-messages";

export const Route = createFileRoute("/(auth)/profile")({
  component: RouteComponent,
  validateSearch: (search) => redirectSearchSchema.parse(search),
  loader: ({ context }) => {
    // The (auth) guard already resolved `userData` through the cache (offline-safe,
    // keeps the last known session) and redirects to /login when logged out — so
    // reuse it here instead of a second getUserData() call. The guard ensures this
    // is non-null on the profile path; the check just narrows the type.
    if (!context.userData) {
      throw redirect({
        to: "/login",
        search: { redirect: context.redirectURL },
      });
    }

    return {
      userData: {
        loggedIn: true,
        profile: context.userData.profile,
      },
    };
  },
});

function RouteComponent() {
  const { t } = useLingui();
  const { userData } = Route.useLoaderData();

  if (!userData.loggedIn || !userData.profile) {
    throw new Error("Invalid state - should have been caught by loader");
  }

  const profile = userData.profile;
  const { redirectURL } = Route.useRouteContext();
  const { redirect: searchRedirect } = Route.useSearch();

  const navigate = Route.useNavigate();
  const router = useRouter();
  const queryClient = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Create initial state object matching userProfile structure
  const initialState = {
    name: profile.name,
    nickname: profile.nickname || "",
    email: profile.email,
    image: profile.image || null,
    isFavoritesPublic: profile.isFavoritesPublic,
  };

  // Current state (what user is editing)
  const [currentData, setCurrentData] = useState(initialState);
  // Saved state (baseline for comparison)
  const [savedData, setSavedData] = useState(initialState);

  // UI-specific states
  const [saving, setSaving] = useState(false);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);
  const [pendingAvatarFile, setPendingAvatarFile] = useState<File | null>(null);
  const [avatarToDelete, setAvatarToDelete] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<{ nickname?: string }>({});

  const validateForm = () => {
    const errors: { nickname?: string } = {};

    // An empty nickname is allowed here (it clears the handle); only validate
    // the characters/length when one is actually provided.
    const trimmed = currentData.nickname.trim();
    if (trimmed) {
      const err = nicknameError(trimmed);
      if (err) errors.nickname = err;
    }

    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSaveProfile = async () => {
    if (!validateForm()) {
      toast.error(t`Please fix the errors before saving.`);
      return;
    }

    setSaving(true);
    setFieldErrors({});

    try {
      const formData = new FormData();
      formData.append("name", currentData.name);
      formData.append("nickname", currentData.nickname || "");
      formData.append(
        "isFavoritesPublic",
        String(currentData.isFavoritesPublic),
      );
      if (pendingAvatarFile) formData.append("avatarFile", pendingAvatarFile);
      if (avatarToDelete && !pendingAvatarFile)
        formData.append("deleteAvatar", "true");

      const response = await fetch("/api/profile", {
        method: "PUT",
        body: formData,
      });

      const data = await handleApiResponse<ProfileUpdateResponse>(response);

      const updatedData = { ...currentData };
      if (data.imageUrl !== undefined) {
        updatedData.image = data.imageUrl;
      }

      setCurrentData(updatedData);
      setPendingAvatarFile(null);
      setAvatarPreview(null);
      setAvatarToDelete(false);
      setSavedData(updatedData);

      await queryClient.invalidateQueries({ queryKey: ["session"] });
      toast.success(t`Profile updated successfully`);

      // Redirect if redirect parameter is present and is a valid string
      if (searchRedirect && typeof searchRedirect === "string") {
        navigate({ to: searchRedirect });
      }
    } catch (err) {
      if (err instanceof ApiException && err.code === "NICKNAME_TAKEN") {
        const message = t`Nickname is already taken`;
        setFieldErrors((prev) => ({ ...prev, nickname: message }));
        toast.error(message);
      } else {
        toast.error(errorMessage(err, t`Failed to update profile`));
      }
    } finally {
      setSaving(false);
    }
  };

  const handleAvatarChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    if (file.size > 5 * 1024 * 1024) {
      toast.error(t`File size must be less than 5 MB`);
      return;
    }

    if (!file.type.startsWith("image/")) {
      toast.error(t`Please select an image file`);
      return;
    }

    const reader = new FileReader();
    reader.onload = (e) => {
      setAvatarPreview(e.target?.result as string);
    };
    reader.readAsDataURL(file);

    setPendingAvatarFile(file);
    setAvatarToDelete(false);
  };

  const handleRemoveAvatar = () => {
    setAvatarPreview(null);
    setPendingAvatarFile(null);
    setAvatarToDelete(true);
    toast.success(t`Avatar will be removed when you save changes.`);
  };

  const handleAvatarClick = () => {
    fileInputRef.current?.click();
  };

  const handleCancelAvatarChange = () => {
    setAvatarPreview(null);
    setPendingAvatarFile(null);
    setAvatarToDelete(false);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const hasChanges = () => {
    const dataChanged =
      currentData.name !== savedData.name ||
      currentData.nickname !== savedData.nickname ||
      currentData.isFavoritesPublic !== savedData.isFavoritesPublic;

    const avatarChanged = pendingAvatarFile !== null || avatarToDelete;

    return dataChanged || avatarChanged;
  };

  const updateField = <K extends keyof typeof currentData>(
    field: K,
    value: (typeof currentData)[K],
  ) => {
    setCurrentData((prev) => ({ ...prev, [field]: value }));
  };

  return (
    <div className="container max-w-4xl mx-auto">
      <div className="space-y-8">
        <ProfileHeader />

        <div className="grid gap-6">
          <ProfilePictureSection
            userProfile={profile}
            currentAvatar={currentData.image}
            avatarPreview={avatarPreview}
            avatarToDelete={avatarToDelete}
            pendingAvatarFile={pendingAvatarFile}
            onAvatarChange={handleAvatarChange}
            onRemoveAvatar={handleRemoveAvatar}
            onAvatarClick={handleAvatarClick}
            onCancelAvatarChange={handleCancelAvatarChange}
            fileInputRef={fileInputRef}
          />

          <BasicInformationSection
            name={currentData.name}
            nickname={currentData.nickname}
            email={currentData.email}
            error={fieldErrors.nickname}
            onNicknameChange={(value) => {
              updateField("nickname", value);
              const trimmed = value.trim();
              const err = trimmed ? nicknameError(trimmed) : undefined;
              setFieldErrors((prev) => ({ ...prev, nickname: err ?? undefined }));
            }}
            onNameChange={(value) => updateField("name", value)}
          />

          <PrivacySection
            isFavoritesPublic={currentData.isFavoritesPublic}
            onToggleFavoritesPublic={(value) =>
              updateField("isFavoritesPublic", value)
            }
            savedNickname={savedData.nickname}
            hasUnsavedChanges={
              currentData.isFavoritesPublic !== savedData.isFavoritesPublic ||
              currentData.nickname !== savedData.nickname
            }
          />
        </div>

        <Separator />

        <ActionButtons
          saving={saving}
          hasChanges={hasChanges()}
          onSave={handleSaveProfile}
          onLogout={async () => {
            try {
              await logoutUser();
            } catch (error) {
              console.error("Sign-out failed:", error);
              toast.error(t`Couldn’t log out`, { description: errorMessage(error) });
              return;
            }
            navigate({
              to: typeof redirectURL === "string" ? redirectURL : "/",
            }).then(() => router.invalidate());
          }}
        />
      </div>
    </div>
  );
}

function ProfileHeader() {
  return (
    <div className="text-center space-y-2">
      <h1 className="text-3xl font-bold tracking-tight"><Trans>Profile Settings</Trans></h1>
      <p className="text-muted-foreground">
        <Trans>Manage your account settings and preferences</Trans>
      </p>
    </div>
  );
}

interface ProfilePictureSectionProps {
  userProfile: NonNullable<UserData>["profile"];
  currentAvatar: string | null;
  avatarPreview: string | null;
  avatarToDelete: boolean;
  pendingAvatarFile: File | null;
  onAvatarChange: (event: ChangeEvent<HTMLInputElement>) => void;
  onRemoveAvatar: () => void;
  onAvatarClick: () => void;
  onCancelAvatarChange: () => void;
  fileInputRef: React.RefObject<HTMLInputElement | null>;
}

function ProfilePictureSection({
  userProfile,
  currentAvatar,
  avatarPreview,
  avatarToDelete,
  pendingAvatarFile,
  onAvatarChange,
  onRemoveAvatar,
  onAvatarClick,
  onCancelAvatarChange,
  fileInputRef,
}: ProfilePictureSectionProps) {
  const { t } = useLingui();
  const pendingFileName = pendingAvatarFile?.name;
  const displayAvatar = avatarToDelete ? null : avatarPreview || currentAvatar;

  if (!userProfile) return null;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Camera className="h-5 w-5" />
          <Trans>Avatar</Trans>
        </CardTitle>
        <CardDescription>
          <Trans>Upload a new avatar for your songbook and live sharing.</Trans>
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div className="flex flex-col items-center space-y-4">
          <div
            className="relative group cursor-pointer"
            onClick={onAvatarClick}
            title={t`Click to change avatar`}
          >
            <AvatarWithFallback
              avatarSrc={displayAvatar || undefined}
              fallbackStr={userProfile.name || ""}
              avatarClassName="h-24 w-24 border-4 border-background shadow-lg transition-all group-hover:border-border"
              fallbackClassName="text-xl font-semibold"
            />
            <div className="absolute inset-0 bg-black/50 rounded-full opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
              <Camera className="h-6 w-6 text-white" />
            </div>
          </div>

          {(pendingAvatarFile || avatarToDelete) && (
            <div className="text-center space-y-1">
              <p
                className={`text-sm font-medium ${avatarToDelete ? "text-destructive" : "text-info"}`}
              >
                {avatarToDelete
                  ? t`Avatar will be removed`
                  : t`Selected: ${pendingFileName}`}
              </p>
              <p className="text-xs text-muted-foreground">
                <Trans>Click “Save Changes” to confirm</Trans>
              </p>
            </div>
          )}

          <div className="flex flex-col items-center space-y-2">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={onAvatarChange}
              className="hidden"
            />
            <div className="flex gap-2">
              <Button variant="outline" size="sm" onClick={onAvatarClick}>
                <Camera className="h-4 w-4 mr-2" />
                <Trans>Choose Picture</Trans>
              </Button>
              {(currentAvatar || avatarPreview) && !avatarToDelete && (
                <Button
                  variant="destructive-outline"
                  size="sm"
                  className="text-foreground"
                  onClick={onRemoveAvatar}
                >
                  <Trans>Remove</Trans>
                </Button>
              )}
              {(pendingAvatarFile || avatarToDelete) && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={onCancelAvatarChange}
                >
                  <Trans>Cancel</Trans>
                </Button>
              )}
            </div>
            <p className="text-xs text-muted-foreground text-center max-w-xs">
              <Trans>JPG, PNG, or GIF up to 5 MB.</Trans>
            </p>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

interface BasicInformationSectionProps {
  name: string;
  nickname: string;
  email: string;
  error?: string;
  onNicknameChange: (value: string) => void;
  onNameChange: (value: string) => void;
}

function BasicInformationSection({
  name,
  nickname,
  email,
  error,
  onNicknameChange,
  onNameChange,
}: BasicInformationSectionProps) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <User className="h-5 w-5" />
          <Trans>Basic Information</Trans>
        </CardTitle>
        <CardDescription><Trans>Update your personal information</Trans></CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="name"><Trans>Display Name</Trans></Label>
          <Input
            id="name"
            value={name}
            onChange={(e) => onNameChange(e.target.value)}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="nickname" className={error ? "text-destructive" : ""}>
            <Trans>Nickname</Trans>
          </Label>
          <Input
            id="nickname"
            value={nickname}
            onChange={(e) => onNicknameChange(e.target.value)}
            className={
              error ? "border-destructive focus-visible:ring-destructive" : ""
            }
          />
          {error ? (
            <p className="text-sm text-destructive font-medium">{error}</p>
          ) : (
            <p className="text-sm text-muted-foreground">
              <Trans>Used instead of your name on your songbook and your live sharing.</Trans>
            </p>
          )}
        </div>
        <div className="space-y-2">
          <Label htmlFor="email"><Trans>Email Address</Trans></Label>
          <Input id="email" value={email} disabled className="bg-muted" />
        </div>
      </CardContent>
    </Card>
  );
}

interface PrivacySectionProps {
  isFavoritesPublic: boolean;
  onToggleFavoritesPublic: (value: boolean) => void;
  // The link only ever works for a nickname that's actually been saved, so
  // this is savedData.nickname rather than the (possibly unsaved) live value.
  savedNickname: string;
  // True when the toggle or nickname has been changed but not saved yet, so
  // the rendered link doesn't reflect the server's actual state.
  hasUnsavedChanges: boolean;
}

function PrivacySection({
  isFavoritesPublic,
  onToggleFavoritesPublic,
  savedNickname,
  hasUnsavedChanges,
}: PrivacySectionProps) {
  const { t } = useLingui();
  const songbookUrl = savedNickname
    ? `${window.location.origin}/?songbook=${encodeURIComponent(savedNickname)}`
    : null;

  const handleCopyLink = async () => {
    if (!songbookUrl) return;
    try {
      await navigator.clipboard.writeText(songbookUrl);
      toast.success(t`Link copied to clipboard`);
    } catch {
      toast.error(t`Failed to copy link`);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <BookOpen className="h-5 w-5" />
          <Trans>Public Songbook</Trans>
        </CardTitle>
        <CardDescription>
          <Trans>
            Let others view your favorites and open your songbook via a direct
            link
          </Trans>
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex items-center justify-between">
          <div className="space-y-1">
            <Label htmlFor="public-favorites" className="font-medium">
              <Trans>Public Favorites</Trans>
            </Label>
            <p className="text-sm text-muted-foreground">
              <Trans>Others can filter by your favorites</Trans>
            </p>
          </div>
          <Switch
            id="public-favorites"
            checked={isFavoritesPublic}
            onCheckedChange={onToggleFavoritesPublic}
          />
        </div>

        {songbookUrl ? (
          <div className="space-y-2">
            <div
              className={cn(
                "flex flex-wrap gap-2 transition-opacity sm:flex-nowrap",
                !isFavoritesPublic && "opacity-50",
              )}
            >
              <Input
                value={songbookUrl}
                readOnly
                disabled={!isFavoritesPublic}
                className="h-10 basis-full font-mono text-sm sm:basis-auto"
              />
              <Button
                variant="outline"
                size="icon"
                className="w-auto flex-1 px-2 sm:size-10 sm:flex-none sm:px-0"
                onClick={handleCopyLink}
                disabled={!isFavoritesPublic}
                title={t`Copy link`}
              >
                <Copy className="h-4 w-4" />
                <span className="sm:hidden"><Trans>Copy link</Trans></span>
              </Button>
              <Popover>
                <PopoverTrigger asChild>
                  <Button
                    variant="outline"
                    size="icon"
                    className="w-auto flex-1 px-2 sm:size-10 sm:flex-none sm:px-0"
                    disabled={!isFavoritesPublic}
                    title={t`Show QR code`}
                  >
                    <QrCode className="h-4 w-4" />
                    <span className="sm:hidden"><Trans>QR code</Trans></span>
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-auto flex flex-col items-center gap-2">
                  <QRCodeSVG
                    value={songbookUrl}
                    size={192}
                    fgColor="var(--primary)"
                    bgColor="var(--popover)"
                  />
                  <p className="text-xs text-muted-foreground">
                    <Trans>Scan to open the songbook</Trans>
                  </p>
                </PopoverContent>
              </Popover>
            </div>
            {hasUnsavedChanges && (
              <p className="text-sm text-warning">
                {isFavoritesPublic
                  ? <Trans>Save changes for the link to work.</Trans>
                  : <Trans>Save changes for the link to stop working.</Trans>}
              </p>
            )}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">
            <Trans>Set a nickname above and save to get a shareable link.</Trans>
          </p>
        )}
      </CardContent>
    </Card>
  );
}

interface ActionButtonsProps {
  saving: boolean;
  hasChanges: boolean;
  onSave: () => void;
  onLogout: () => void;
}

function ActionButtons({
  saving,
  hasChanges,
  onSave,
  onLogout,
}: ActionButtonsProps) {
  const isOnline = useIsOnline();
  return (
    <div className="flex flex-row flex-wrap-reverse gap-3 justify-between">
      <Button
        variant="destructive-outline"
        onClick={onLogout}
        className="text-foreground sm:w-auto"
        disabled={!isOnline}
      >
        <LogOut className="mr-2 h-4 w-4" /> <Trans>Log out</Trans>
      </Button>
      <Button
        onClick={onSave}
        disabled={saving || !hasChanges || !isOnline}
        className="sm:w-auto"
      >
        {saving ? (
          <>
            <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-b-current mr-2" />
            <Trans>Saving...</Trans>
          </>
        ) : (
          <>
            <Save className="mr-2 h-4 w-4" /> <Trans>Save Changes</Trans>
          </>
        )}
      </Button>
    </div>
  );
}
