import { useEffect } from "react";
import { ErrorComponent, type ErrorComponentProps } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { isMissingFile, reloadForMissingFile } from "@/lib/stale-files";

export function PageError({ error }: ErrorComponentProps) {
    const missing = isMissingFile(error);
    useEffect(() => {
        if (missing) void reloadForMissingFile(error);
    }, [missing, error]);

    if (!missing) return <ErrorComponent error={error} />;
    return (
        <div className="flex flex-col items-start gap-3 p-6">
            <p className="text-muted-foreground">The panel was updated, so this page needs a reload.</p>
            <Button onClick={() => location.reload()}>Reload</Button>
        </div>
    );
}
