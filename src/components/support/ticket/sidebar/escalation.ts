import { supportRequest, ticketPath, useSupportMutation } from "@/lib/support/api";

export function useClearEscalation(ticketId: string) {
    return useSupportMutation<void>(
        (session) => supportRequest(session, "DELETE", ticketPath(ticketId, "/escalate")),
        [["ticket", ticketId], ["tickets"], ["feed"]],
    );
}
