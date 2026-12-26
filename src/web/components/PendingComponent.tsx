import { LoaderCircle } from "lucide-react";

type PendingComponentProps = {
  title: string;
  text: string;
};

function PendingComponent({ title, text }: PendingComponentProps) {
  return (
    <div className="flex flex-col items-center justify-center min-h-screen p-4">
      <div className="max-w-md w-full outline-primary outline-2 rounded-lg shadow-lg p-6 text-center">
        <LoaderCircle className="mx-auto mb-4 size-8 animate-spin text-primary" />
        <h1 className="text-2xl font-bold mb-2">{title}</h1>
        <p className="text-muted-foreground">{text}</p>
      </div>
    </div>
  );
}

export default PendingComponent;
