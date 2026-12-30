import React from "react";
import { cn } from "~/lib/utils";
import { SongData } from "src/lib/songData";

interface BackgroundImageProps {
  songData: SongData;
  id: string;
  className?: string;
}

const BackgroundImage: React.FC<BackgroundImageProps> = ({
  songData,
  id,
  className,
}) => {
  const url = songData.backgroundURL();
  // Source-themed songs have no image: the themed background shows instead.
  if (!url) return null;
  // the image has to be slightly larger than necessary to avoid vignetting - that is the reason for the outer wrapper
  return (
    <div className="absolute top-0 left-0 h-full w-full overflow-clip -z-20 hc:hidden">
      <div
        className={cn(
          "absolute -inset-20 bg-image blur-2xl dark:-inset-[5%] dark:blur-lg overflow-hidden transition-all duration-500 ease-in-out",
          className,
        )}
        id={id}
        style={{ backgroundImage: `url("${url}")` }}
      >
        <div className="w-full h-full bg-card/55 dark:bg-background/65"></div>
      </div>
    </div>
  );
};

export default BackgroundImage;
