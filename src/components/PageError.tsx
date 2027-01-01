import { useEffect, useRef } from "react";
import { ErrorComponent, type ErrorComponentProps } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { claimReload, isMissingFile, refetchPageFiles } from "@/lib/stale-files";

export function PageError({ error }: ErrorComponentProps) {
    const missing = isMissingFile(error);
    const mounted = useRef(false);

    const reload = async () => {
        await refetchPageFiles(error);
        // Someone who moved on to another page may be typing there.
        if (mounted.current) location.reload();
    };

    useEffect(() => {
        mounted.current = true;
        if (missing && claimReload()) void reload();
        return () => {
            mounted.current = false;
        };
    }, [missing, error]);

    if (!missing) return <ErrorComponent error={error} />;
    return (
        <div className="flex flex-col items-start gap-3 p-6">
            <p className="text-muted-foreground">The panel was updated, so this page needs a reload.</p>
            <Button onClick={reload}>Reload</Button>
        </div>
    );
}
