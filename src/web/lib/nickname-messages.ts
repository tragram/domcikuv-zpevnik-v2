import { t } from "@lingui/core/macro";
import { NICKNAME_MAX_LENGTH, NICKNAME_REGEX } from "src/lib/nickname";

// Localized counterparts of src/lib/nickname's English messages (src/lib is
// shared with the worker and can't use Lingui). The rules themselves stay there.

export function nicknameRulesMessage(): string {
  return t`Nickname can only contain letters, numbers, and the characters . _ -`;
}

/** Localized error for an invalid nickname, or null if it is valid. */
export function localizedNicknameError(value: string): string | null {
  if (value.length === 0) return t`Please enter a nickname`;
  if (value.length > NICKNAME_MAX_LENGTH) {
    const max = NICKNAME_MAX_LENGTH;
    return t`Nickname is too long (max ${max} characters)`;
  }
  if (!NICKNAME_REGEX.test(value)) return nicknameRulesMessage();
  return null;
}
