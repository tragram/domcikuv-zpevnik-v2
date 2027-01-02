import { splitList } from "src/lib/text-list";
import { ExternalLink, LoaderCircle, Play, Search } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { t } from "@lingui/core/macro";
import { Trans } from "@lingui/react/macro";

import { useIsOnline } from "~/hooks/use-is-online";
import { errorMessage } from "~/lib/error-message";
import {
  parseYoutubeId,
  youtubeEmbedUrl,
  youtubeThumbnailUrl,
  youtubeWatchUrl,
} from "src/lib/youtube";
import { searchYoutube } from "~/services/editor-service";
import { Button } from "~/components/ui/button";
import MetadataField from "./MetadataField";

const YOUTUBE = "YouTube"; // brand name, never translated

interface YoutubeFieldProps {
  value?: string;
  onChange: (value: string) => void;
  /** Used to build the auto-search query. */
  title: string;
  /** As stored: several names are separated, see src/lib/text-list.ts. */
  artist: string;
  modified: boolean;
  error?: string;
}

const YoutubeField: React.FC<YoutubeFieldProps> = ({
  value,
  onChange,
  title,
  artist,
  modified,
  error,
}) => {
  const isOnline = useIsOnline();
  const [isSearching, setIsSearching] = useState(false);
  // The video whose player is open; a new link shows its thumbnail again.
  const [playingId, setPlayingId] = useState<string>();

  const query = [...splitList(artist), title].join(" ").trim();
  const canSearch = isOnline && query.length > 1 && !isSearching;
  const videoId = parseYoutubeId(value);

  const handleSearch = async () => {
    setIsSearching(true);
    try {
      const result = await searchYoutube(query);
      if (result) {
        onChange(result.id);
        const resultTitle = result.title;
        toast.success(t`Found: ${resultTitle}`);
      } else {
        toast.info(t`No video found for this title and artist.`);
      }
    } catch (e) {
      console.error("YouTube search failed:", e);
      // The worker returns a user-facing message (e.g. quota reached); show it.
      toast.error(errorMessage(e, t`YouTube search failed. Please try again.`));
    } finally {
      setIsSearching(false);
    }
  };

  return (
    <div className="space-y-1.5">
      <MetadataField
        label={YOUTUBE}
        onChange={onChange}
        placeholder={t`Paste a link or auto-search`}
        value={value}
        modified={modified}
        description={t`Link to a YouTube video. Use Auto-search to find it from the title and artist. The video should match the song, including its key and capo.`}
        error={error}
        action={
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="metadata-field-action"
            aria-label={t`Auto-search YouTube`}
            disabled={!canSearch}
            onClick={handleSearch}
            title={
              !isOnline
                ? t`You’re offline — search needs an internet connection.`
                : query.length <= 1
                  ? t`Enter a title and artist first.`
                  : t`Find the first matching video on YouTube`
            }
          >
            {isSearching ? (
              <LoaderCircle className="size-4 animate-spin" />
            ) : (
              <Search className="size-4" />
            )}
            <span><Trans>Auto-search</Trans></span>
          </Button>
        }
      />
      {videoId && (
        <div className="overflow-hidden rounded-md border border-border bg-card">
          {playingId === videoId ? (
            <iframe
              className="block aspect-video w-full"
              src={youtubeEmbedUrl(videoId)}
              title={t`YouTube video player`}
              allow="autoplay; encrypted-media; picture-in-picture"
              allowFullScreen
            />
          ) : (
            // Loads the player only on demand: an iframe per editor open would
            // be heavy, and it would start fetching from YouTube for nothing.
            <button
              type="button"
              onClick={() => setPlayingId(videoId)}
              aria-label={t`Play video`}
              className="group relative block aspect-video w-full cursor-pointer"
            >
              <img
                src={youtubeThumbnailUrl(videoId)}
                alt=""
                className="size-full object-cover"
              />
              <span className="absolute inset-0 flex items-center justify-center bg-overlay/30 transition-colors group-hover:bg-overlay/15">
                <span className="flex size-12 items-center justify-center rounded-full bg-overlay text-overlay-foreground">
                  <Play className="ml-0.5 size-5 fill-current" />
                </span>
              </span>
            </button>
          )}
          <a
            href={youtubeWatchUrl(videoId)}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center justify-end gap-1 px-2 py-1 text-xs text-primary hover:underline"
          >
            <ExternalLink className="h-3 w-3 shrink-0" />
            <Trans>Open on YouTube</Trans>
          </a>
        </div>
      )}
    </div>
  );
};

export default YoutubeField;
