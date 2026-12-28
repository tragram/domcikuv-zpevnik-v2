import { eq } from "drizzle-orm";
import { user } from "src/lib/db/schema";
import {
  AVATAR_EXTENSIONS,
  updateUserProfileSchema,
  type ProfileUpdateData,
  type UserProfileDB,
} from "src/lib/contracts/users";
import {
  deleteAvatar,
  getUserProfile,
  isNicknameTaken,
  updateAvatar,
} from "../helpers/user-helpers";
import { failJSend, successJSend } from "./responses";
import { buildApp } from "./utils";

const profileApp = buildApp()
  .get("/", async (c) => {
    const userData = c.var.USER;
    if (!userData) {
      return successJSend(c, null as UserProfileDB);
    }

    const db = c.var.db;
    const profile = await getUserProfile(db, userData.id);
    return successJSend(c, profile as UserProfileDB);
  })

  .put("/", async (c) => {
    const userData = c.var.USER;
    if (!userData) {
      return failJSend(c, "User not authenticated", 401);
    }

    const formData = await c.req.formData();

    // Zod throws automatically if this fails; our global handler catches it
    const validated = updateUserProfileSchema.parse({
      name: (formData.get("name") as string).trim(),
      nickname: (formData.get("nickname") as string)?.trim() || undefined,
      isFavoritesPublic: formData.get("isFavoritesPublic") === "true",
    });

    const db = c.var.db;

    // Handle Nickname Uniqueness
    if (validated.nickname && await isNicknameTaken(db, validated.nickname, userData.id)) {
      return failJSend(
        c,
        "This nickname is already taken. Please choose another.",
        409, // Conflict status code
        "NICKNAME_TAKEN",
      );
    }

    let newImageUrl: string | null = null;
    let imageChanged = false;

    // Handle avatar operations
    const avatarFile = formData.get("avatarFile") as File | null;
    const shouldDeleteAvatar = formData.get("deleteAvatar") === "true";
    const currentUserProfile = await getUserProfile(db, userData.id);
    const currentImage = currentUserProfile?.image;

    if (avatarFile && avatarFile.size > 0) {
      if (!AVATAR_EXTENSIONS.has(avatarFile.type)) {
        return failJSend(c, "File must be a JPG, PNG, GIF or WebP image", 400, "FILE_NOT_IMAGE");
      }
      if (avatarFile.size > 5 * 1024 * 1024) {
        return failJSend(
          c,
          "File size must be less than 5MB",
          400,
          "IMAGE_TOO_LARGE",
        );
      }

      newImageUrl = await updateAvatar(
        db,
        c.env.R2_BUCKET,
        c.env.CLOUDFLARE_R2_URL,
        currentUserProfile,
        avatarFile,
      );
      imageChanged = true;

      if (currentImage) {
        // Localized try/catch: we don't want to fail the whole profile update
        // just because the old avatar deletion from R2 failed
        try {
          await deleteAvatar(
            db,
            currentUserProfile.id,
            c.env.R2_BUCKET,
            c.env.CLOUDFLARE_R2_URL,
            currentImage,
          );
        } catch (error) {
          console.error("Failed to delete old avatar:", error);
        }
      }
    } else if (shouldDeleteAvatar && currentImage) {
      try {
        await deleteAvatar(
          db,
          currentUserProfile.id,
          c.env.R2_BUCKET,
          c.env.CLOUDFLARE_R2_URL,
          currentImage,
        );
      } catch (r2Error) {
        console.error("R2 deletion error:", r2Error);
      }
      newImageUrl = null;
      imageChanged = true;
    }

    const updateData: Partial<typeof user.$inferInsert> = {
      name: validated.name,
      nickname: validated.nickname || null,
      isFavoritesPublic: validated.isFavoritesPublic,
      updatedAt: new Date(),
    };

    if (imageChanged) {
      updateData.image = newImageUrl;
    }

    await db
      .update(user)
      .set(updateData)
      .where(eq(user.id, userData.id))
      .execute();

    return successJSend(c, {
      imageUrl: imageChanged ? newImageUrl : undefined,
    } as ProfileUpdateData);
  })
  .delete("/avatar", async (c) => {
    const userData = c.var.USER;
    if (!userData) {
      return failJSend(c, "User not authenticated", 401);
    }

    const db = c.var.db;

    // We let global handler catch generic errors, but specifically catch R2 failures
    // to still return success if the DB update happens
    try {
      await deleteAvatar(
        db,
        userData.id,
        c.env.R2_BUCKET,
        c.env.CLOUDFLARE_R2_URL,
      );
    } catch (r2Error) {
      console.error("R2 deletion error:", r2Error);
    }

    return successJSend(c, null);
  });

export default profileApp;
