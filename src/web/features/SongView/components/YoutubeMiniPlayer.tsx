import { useLingui } from "@lingui/react/macro";
import { useDrag } from "@use-gesture/react";
import { GripHorizontal, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { youtubeEmbedUrl } from "src/lib/youtube";
import { Button } from "~/components/ui/button";
import { cn } from "~/lib/utils";

interface YoutubeMiniPlayerProps {
  youtubeId: string;
  onClose: () => void;
}

type Position = [left: number, top: number];

// Which way each corner grows the player: -1 is left/up, 1 is right/down.
type Corner = { x: -1 | 1; y: -1 | 1; className: string };

const CORNERS: Corner[] = [
  { x: -1, y: -1, className: "-left-2 -top-2 any-pointer-coarse:-left-8 any-pointer-coarse:-top-8 cursor-nwse-resize" },
  { x: 1, y: -1, className: "-right-2 -top-2 any-pointer-coarse:-right-8 any-pointer-coarse:-top-8 cursor-nesw-resize" },
  { x: -1, y: 1, className: "-bottom-2 -left-2 any-pointer-coarse:-bottom-8 any-pointer-coarse:-left-8 cursor-nesw-resize" },
  { x: 1, y: 1, className: "-bottom-2 -right-2 any-pointer-coarse:-bottom-8 any-pointer-coarse:-right-8 cursor-nwse-resize" },
];

const ASPECT_RATIO = 16 / 9;
const MIN_WIDTH = 200; // the smallest player YouTube supports
const HEADER_HEIGHT = 36; // h-9

function clampPosition([left, top]: Position, player: HTMLDivElement): Position {
  const { clientWidth, clientHeight } = document.documentElement;
  return [
    Math.max(0, Math.min(left, clientWidth - player.offsetWidth)),
    Math.max(0, Math.min(top, clientHeight - player.offsetHeight)),
  ];
}

/** Resizes from one corner while the opposite one stays where it is. */
function resizeFromCorner(
  start: DOMRect,
  corner: Corner,
  [moveX, moveY]: [number, number],
): { position: Position; width: number } {
  const { clientWidth, clientHeight } = document.documentElement;
  const roomX = corner.x === 1 ? clientWidth - start.left : start.right;
  const roomY = corner.y === 1 ? clientHeight - start.top : start.bottom;
  const maxWidth = Math.min(roomX, (roomY - HEADER_HEIGHT) * ASPECT_RATIO);
  // The movement projected onto the video's diagonal, so the corner follows
  // the pointer as closely as the fixed aspect ratio allows.
  const growth =
    (ASPECT_RATIO * (ASPECT_RATIO * moveX * corner.x + moveY * corner.y)) /
    (ASPECT_RATIO ** 2 + 1);
  const width = Math.min(maxWidth, Math.max(MIN_WIDTH, start.width + growth));
  const height = HEADER_HEIGHT + width / ASPECT_RATIO;
  return {
    width,
    position: [
      corner.x === 1 ? start.left : start.right - width,
      corner.y === 1 ? start.top : start.bottom - height,
    ],
  };
}

// A real OS-level Picture-in-Picture window can't host a YouTube iframe:
// Document Picture-in-Picture windows never send a Referer header on their
// requests (a known, wontfix browser limitation), and YouTube's embedded
// player now rejects playback without one (error 153). So this floats the
// player in-page instead, which keeps the normal page referrer intact.
export const YoutubeMiniPlayer = ({
  youtubeId,
  onClose,
}: YoutubeMiniPlayerProps) => {
  const { t } = useLingui();
  const playerRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<Position>();
  const [width, setWidth] = useState<number>();
  // Set only during a resize. The video keeps this width and is just scaled
  // until the end: YouTube can't keep up with a new size on every movement.
  const [videoWidth, setVideoWidth] = useState<number>();
  const bindDrag = useDrag(
    ({ event, offset }) => {
      if (event.type === "keydown") event.preventDefault();
      const player = playerRef.current;
      if (player) setPosition(clampPosition(offset, player));
    },
    {
      from: () => {
        const rect = playerRef.current?.getBoundingClientRect();
        return rect ? [rect.left, rect.top] : [0, 0];
      },
    },
  );
  const bindResize = useDrag(({ event, args, movement, memo, last }) => {
    if (event.type === "keydown") event.preventDefault();
    const [corner] = args as [Corner];
    // The size at the start of the drag, kept by returning it as the memo.
    const start = (memo ?? playerRef.current?.getBoundingClientRect()) as
      | DOMRect
      | undefined;
    if (!start) return;
    const resized = resizeFromCorner(start, corner, movement);
    setPosition(resized.position);
    setWidth(resized.width);
    setVideoWidth(last ? undefined : start.width);
    return start;
  });

  useEffect(() => {
    const keepPlayerVisible = () => {
      const player = playerRef.current;
      if (player) {
        setPosition((current) => current && clampPosition(current, player));
      }
    };
    window.addEventListener("resize", keepPlayerVisible);
    return () => window.removeEventListener("resize", keepPlayerVisible);
  }, []);

  return (
    <div
      ref={playerRef}
      className="group fixed bottom-6 left-6 z-50 w-72 max-w-[min(100%,calc((100dvh-2.25rem)*16/9))]"
      style={{
        width,
        ...(position && { left: position[0], top: position[1], bottom: "auto" }),
      }}
    >
      <div className="overflow-hidden rounded-lg bg-background shadow-xl">
        <div className="flex h-9 items-center gap-1 pr-1">
          {/* touch-none!: SongView.css sets touch-action on everything in the song view. */}
          <button
            {...bindDrag()}
            type="button"
            className="flex h-full flex-1 touch-none! cursor-grab select-none items-center justify-center pl-7 text-muted-foreground active:cursor-grabbing focus-visible:outline-2 focus-visible:-outline-offset-2"
            aria-label={t`Move video with arrow keys`}
            title={t`Drag to move video`}
          >
            <GripHorizontal aria-hidden="true" className="pointer-events-none size-4" />
          </button>
          <Button
            type="button"
            size="icon"
            variant="circular"
            className="size-6"
            onClick={onClose}
            aria-label={t`Close video`}
            title={t`Close video`}
          >
            <X className="size-3" />
          </Button>
        </div>
        <div className="aspect-video w-full overflow-hidden">
          {/* Held handles: the video would swallow the pointer and the drag would never end. */}
          <iframe
            className="block aspect-video w-full origin-top-left group-has-[button:active]:pointer-events-none"
            style={
              videoWidth && width
                ? { width: videoWidth, transform: `scale(${width / videoWidth})` }
                : undefined
            }
            src={youtubeEmbedUrl(youtubeId)}
            title={t`YouTube video player`}
            allow="autoplay; encrypted-media; picture-in-picture"
            allowFullScreen
          />
        </div>
      </div>
      {CORNERS.map((corner, index) => {
        // One corner is enough for the keyboard; the rest are for the pointer.
        const isKeyboardHandle = index === CORNERS.length - 1;
        return (
          <button
            key={corner.className}
            {...bindResize(corner)}
            type="button"
            className={cn(
              // Fingers need a bigger handle; it grows outwards, away from the video.
              "absolute size-4 touch-none! rounded focus-visible:outline-2 any-pointer-coarse:size-11",
              corner.className,
            )}
            tabIndex={isKeyboardHandle ? 0 : -1}
            aria-hidden={!isKeyboardHandle}
            aria-label={t`Resize video with arrow keys`}
            title={t`Drag to resize video`}
          />
        );
      })}
    </div>
  );
};
