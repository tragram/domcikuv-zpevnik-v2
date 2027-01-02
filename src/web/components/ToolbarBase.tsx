import React from "react";
import { cn } from "~/lib/utils";
import { controlFrame } from "./ui/button";

interface ToolbarBaseProps {
  children: React.ReactNode;
  isVisible?: boolean;
}

const ToolbarBase: React.FC<ToolbarBaseProps> = ({
  children,
  isVisible = true,
}) => {
  return (
    <div
      className={cn(
        "toolbar-container fixed top-0 left-0 right-0 flex justify-center w-full p-2 sm:p-4 z-30 transition-transform duration-300 ease-in-out",
        isVisible ? "translate-y-0" : "-translate-y-full",
      )}
      style={{ willChange: "transform" }}
    >
      <div
        className={cn(
          // As wide on every page, so that the buttons at the end stay in place.
          // Glass; in light mode, the shadow alone sets it apart from the page.
          "relative w-full max-w-[94rem] bg-toolbar backdrop-blur-md backdrop-saturate-150 rounded-full shadow-[0_1px_3px_rgb(0_0_0/0.4),0_8px_24px_rgb(0_0_0/0.28)] flex gap-2 p-2 items-center justify-center h-full",
          controlFrame,
        )}
        id="toolbar"
      >
        <div className="flex gap-2 w-full h-full">{children}</div>
      </div>
    </div>
  );
};

export default ToolbarBase;
