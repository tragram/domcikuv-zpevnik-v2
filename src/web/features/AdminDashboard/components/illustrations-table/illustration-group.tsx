import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouteContext } from "@tanstack/react-router";
import { ChevronDown, ChevronRight, Plus } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { IllustrationPromptDB, SongIllustrationDB } from "src/lib/db/schema";
import FormDialog from "~/components/dialogs/form-dialog";
import PreviewDialog from "~/components/dialogs/preview-dialog";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "~/components/ui/collapsible";
import { cn } from "~/lib/utils";
import { ImportedSourceBadge } from "../imported-source-badge";
import { IllustrationCard, PendingIllustrationCard } from "./illustration-card";
import {
  IllustrationForm,
  IllustrationSubmitData,
} from "./illustration-form/illustration-form";
import { PromptCreateDialog } from "./prompt-create-dialog";
import type { IllustrationSong } from "~/services/illustration-service";
import type { IllustrationCreateSchema, IllustrationGenerateSchema } from "src/lib/contracts/api-types";
import { PromptCard } from "./prompt-card";
import { createIllustration, generateIllustration } from "~/services/illustration-service";

interface SongIllustrationsGroupProps {
  song: IllustrationSong;
  illustrations: SongIllustrationDB[];
  prompts: Record<string, IllustrationPromptDB>;
  isExpanded: boolean;
  onToggleExpanded: () => void;
  showDeleted: boolean;
}

export function SongIllustrationsGroup({
  song,
  illustrations,
  prompts,
  isExpanded,
  onToggleExpanded,
  showDeleted,
}: SongIllustrationsGroupProps) {
  const queryClient = useQueryClient();
  const [previewImage, setPreviewImage] = useState<string | null>(null);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [isSectionIllustrationDialogOpen, setIsSectionIllustrationDialogOpen] =
    useState(false);
  const someActive = Boolean(song.currentIllustrationId);

  const filteredIllustrations = showDeleted
    ? illustrations
    : illustrations.filter((i) => !i.deleted);
  const adminApi = useRouteContext({ from: "/admin" }).api.admin;
  const songPrompts = Object.values(prompts).filter(
    (p) => p.songId === song.id,
  );
  const activeIllustration = illustrations.find(
    (i) => i.id === song.currentIllustrationId,
  );
  const activePromptId = activeIllustration?.promptId;

  const createMutation = useMutation({
    mutationFn: async (data: IllustrationCreateSchema) => {
      return await createIllustration(adminApi, data);
    },
    onSuccess: () => {
      toast.success("Illustration created successfully");
      setIsDialogOpen(false);
      queryClient.invalidateQueries({ queryKey: ["illustrationsAdmin"] });
      queryClient.invalidateQueries({ queryKey: ["promptsAdmin"] });
      queryClient.invalidateQueries({ queryKey: ["songDBAdmin"] });

      if (!isExpanded) onToggleExpanded();
    },
    onError: (error) => {
      console.error("Create illustration error:", error);
      // Ensure the specific server error message is shown
      toast.error(error?.message || "Failed to create illustration");
    },
  });

  const generateMutation = useMutation({
    mutationFn: async (data: IllustrationGenerateSchema) => {
      return await generateIllustration(adminApi, data);
    },
    onSuccess: () => {
      toast.success("Illustration generated successfully");
      setIsDialogOpen(false);
      queryClient.invalidateQueries({ queryKey: ["illustrationsAdmin"] });
      queryClient.invalidateQueries({ queryKey: ["promptsAdmin"] });
      queryClient.invalidateQueries({ queryKey: ["songDBAdmin"] });

      if (!isExpanded) onToggleExpanded();
    },
    onError: (error) => {
      console.error("Generate illustration error:", error);
      // Ensure the specific server error message is shown
      toast.error(error?.message || "Failed to generate illustration");
    },
  });

  const handleCreateIllustration = async ({
    illustrationData,
    mode,
  }: IllustrationSubmitData) => {
    try {
      if (mode === "manual") {
        await createMutation.mutateAsync(
          illustrationData as IllustrationCreateSchema,
        );
      } else {
        await generateMutation.mutateAsync(
          illustrationData as IllustrationGenerateSchema,
        );
      }
    } catch (error) {
      // Error handling is done in onError callbacks
      console.error("Illustration creation/generation error:", error);
    }
  };

  const isLoading = createMutation.isPending || generateMutation.isPending;

  return (
    <>
      <Collapsible open={isExpanded} onOpenChange={onToggleExpanded}>
        <div
          className={cn(
            "flex items-center justify-between p-3 rounded-lg border hover:bg-muted/50 transition-colors gap-2",
            someActive ? "" : "border-destructive border-2",
          )}
        >
          <CollapsibleTrigger className="flex items-center gap-2 sm:gap-3 flex-1 min-w-0 text-left">
            {isExpanded ? (
              <ChevronDown className="h-4 w-4 text-muted-foreground flex-shrink-0" />
            ) : (
              <ChevronRight className="h-4 w-4 text-muted-foreground flex-shrink-0" />
            )}
            <div className="flex-shrink-0 min-w-0 max-w-[200px] sm:max-w-none">
              <div className="flex items-center gap-2">
                <h4
                  className="font-medium truncate"
                  title={song.title || "Unknown Song"}
                >
                  {song.title || "Unknown Song"}
                </h4>
                {song.sourceAttribution && (
                  <ImportedSourceBadge
                    sourceId={song.sourceAttribution.sourceId}
                    url={song.sourceAttribution.url}
                  />
                )}
              </div>
              <p
                className="text-sm text-muted-foreground truncate"
                title={song.artist}
              >
                {song.artist}
              </p>
            </div>

            {/* Thumbnail Preview Row - Hidden on mobile, shown on larger screens */}
            <div className="hidden sm:flex items-center gap-2 ml-4 flex-1 overflow-hidden">
              {filteredIllustrations.slice(0, 3).map((illustration, index) => (
                <div key={illustration.id} className="relative flex-shrink-0">
                  <img
                    src={illustration.thumbnailURL}
                    alt={`${song.title} preview ${index + 1}`}
                    className={cn(
                      "w-10 h-10 sm:w-12 sm:h-12 rounded object-cover border-2 shadow-sm hover:shadow-md transition-shadow cursor-pointer",
                      illustration.id === song.currentIllustrationId
                        ? "border-primary"
                        : "",
                    )}
                    onClick={(e) => {
                      e.stopPropagation();
                      setPreviewImage(illustration.imageURL);
                    }}
                  />
                </div>
              ))}
              {filteredIllustrations.length > 3 && (
                <div className="w-10 h-10 sm:w-12 sm:h-12 rounded bg-muted border shadow-sm flex items-center justify-center text-xs font-medium text-muted-foreground flex-shrink-0">
                  +{filteredIllustrations.length - 3}
                </div>
              )}
            </div>
          </CollapsibleTrigger>

          <div className="flex items-center gap-1 sm:gap-2 flex-shrink-0">
            {!someActive && (
              <Badge
                variant="secondary"
                className="text-xs bg-destructive text-destructive-foreground px-1 sm:px-2"
              >
                <span className="hidden sm:inline">none active</span>
                <span className="sm:hidden">inactive</span>
              </Badge>
            )}
            <Badge
              variant="secondary"
              className={cn(
                "text-xs px-1 sm:px-2",
                filteredIllustrations.length === 0 ? "bg-destructive text-destructive-foreground" : "",
              )}
            >
              <span className="hidden sm:inline">
                {filteredIllustrations.length} total
              </span>
              <span className="sm:hidden">{filteredIllustrations.length}</span>
            </Badge>
            <FormDialog
              trigger={
                <Button
                  size="sm"
                  className="h-8 w-8 p-0 bg-primary hover:bg-primary/90 text-primary-foreground shadow-sm"
                  onClick={(e) => e.stopPropagation()}
                  disabled={isLoading}
                >
                  <Plus className="h-4 w-4" />
                </Button>
              }
              title={`Add New Illustration for "${song.title}"`}
              maxWidth="2xl"
              open={isDialogOpen}
              onOpenChange={setIsDialogOpen}
            >
              <IllustrationForm
                illustration={{ songId: song.id, isActive: !someActive }}
                activePromptId={activePromptId}
                onSave={handleCreateIllustration}
                isLoading={isLoading}
                onSuccess={() => setIsDialogOpen(false)}
              />
            </FormDialog>
          </div>
        </div>

        <CollapsibleContent>
          <div className="px-1 md:px-3 pb-4 space-y-6">
            {/* Prompts Section */}
            <div className="mt-4">
              <div className="flex items-end justify-between mb-2 border-b pb-1.5">
                <h5 className="text-sm font-semibold text-muted-foreground">
                  Prompts ({songPrompts.length})
                </h5>
                <PromptCreateDialog songId={song.id} songPrompts={songPrompts} />
              </div>

              {songPrompts.length === 0 ? (
                <div className="p-6 text-center text-muted-foreground border-2 border-dashed rounded-lg bg-muted/20">
                  <p className="text-sm">No prompts generated yet.</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  {songPrompts.map((prompt) => (
                    <PromptCard key={prompt.id} prompt={prompt} />
                  ))}
                </div>
              )}
            </div>

            {/* Illustrations Section */}
            <div>
              <div className="flex items-end justify-between mb-2 border-b pb-1.5">
                <h5 className="text-sm font-semibold text-muted-foreground">
                  Illustrations ({filteredIllustrations.length})
                </h5>

                <FormDialog
                  trigger={
                    <Button size="sm" variant="outline" className="h-7 text-xs">
                      <Plus className="h-3 w-3 mr-1" /> Add Illustration
                    </Button>
                  }
                  title={`Add New Illustration for "${song.title}"`}
                  maxWidth="2xl"
                  open={isSectionIllustrationDialogOpen}
                  onOpenChange={setIsSectionIllustrationDialogOpen}
                >
                  <IllustrationForm
                    illustration={{ songId: song.id, isActive: !someActive }}
                    activePromptId={activePromptId}
                    onSave={handleCreateIllustration}
                    isLoading={isLoading}
                    onSuccess={() => setIsSectionIllustrationDialogOpen(false)}
                  />
                </FormDialog>
              </div>

              {filteredIllustrations.length === 0 && !isLoading ? (
                <div className="p-8 text-center text-muted-foreground border-2 border-dashed rounded-lg bg-muted/20">
                  <p className="text-sm">No illustrations yet</p>
                  <p className="text-xs mt-1">
                    Click the + button above to create one
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
                  {filteredIllustrations
                    .filter((illustration) => prompts[illustration.promptId])
                    .map((illustration) => (
                      <IllustrationCard
                        key={illustration.id}
                        song={song}
                        illustration={illustration}
                        onPreview={setPreviewImage}
                        prompt={prompts[illustration.promptId]}
                      />
                    ))}

                  {/* AI Generation Pending Card */}
                  {generateMutation.isPending && generateMutation.variables && (
                    <PendingIllustrationCard
                      imageModel={generateMutation.variables.imageModel}
                      summaryModel={generateMutation.variables.summaryModel}
                      summaryPromptVersion={
                        generateMutation.variables.promptVersion
                      }
                      isGenerating={true}
                    />
                  )}

                  {/* Manual Creation Pending Card */}
                  {createMutation.isPending &&
                    createMutation.variables &&
                    (() => {
                      const vars = createMutation.variables;
                      const usedPrompt = vars.promptId
                        ? prompts[vars.promptId]
                        : null;
                      return (
                        <PendingIllustrationCard
                          imageModel={vars.imageModel}
                          summaryModel={
                            usedPrompt?.summaryModel || vars.summaryModel
                          }
                          summaryPromptVersion={
                            usedPrompt?.summaryPromptVersion ||
                            vars.summaryPromptVersion
                          }
                          isGenerating={false}
                        />
                      );
                    })()}
                </div>
              )}
            </div>
          </div>
        </CollapsibleContent>
      </Collapsible>
      <PreviewDialog
        open={!!previewImage}
        onOpenChange={(open) => !open && setPreviewImage(null)}
        title={`Image Preview - ${song.title}`}
        maxWidth="4xl"
      >
        <div className="flex justify-center">
          <img
            src={previewImage!}
            alt="Full size preview"
            className="max-w-full max-h-[70vh] object-contain rounded-lg shadow-lg"
          />
        </div>
      </PreviewDialog>
    </>
  );
}
