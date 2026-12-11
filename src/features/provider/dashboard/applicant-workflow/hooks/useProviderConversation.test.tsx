import { useEffect } from "react";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { beforeEach, describe, it, expect, vi } from "vitest";
import {
  WorkspaceFixture,
  scopeFor,
  current,
  deferred,
} from "@/features/provider/workspaces/testing/workspace-fixture";
import { invalidateCurrentUser } from "@/lib/api/use-current-user";
import { ApiError } from "@/lib/api/client";
import { invalidateGlobalAttention } from "@/lib/attention/hooks/use-global-attention";
import { WorkflowSession, useWorkflowSession } from "../workflow-session";
import {
  getConversationHistory,
  acknowledgeConversation,
  sendConversationMessage,
  type ConversationHistory,
  type ConversationReadAcknowledgement,
} from "../api/conversation";
import type * as ConversationApi from "../api/conversation";
import {
  conversationHistory,
  applicantMessage,
  memberB,
} from "../testing/conversation-fixture";
import { createApplicantWorkspace } from "../testing/workspace-fixture";
import type { WorkflowListingContext } from "../workflow-model";
import { MessagesSection } from "../components/MessagesSection";
import { applicantWorkflowCopy } from "../copy";

vi.mock("../api/conversation", async (original) => ({
  ...(await original<typeof ConversationApi>()),
  getConversationHistory: vi.fn(),
  acknowledgeConversation: vi.fn(),
  sendConversationMessage: vi.fn(),
}));
vi.mock("../api/documents", () => ({
  listDocumentRequests: vi.fn().mockResolvedValue([]),
  reviewDocument: vi
    .fn()
    .mockRejectedValue(new Error("document review failed")),
}));
vi.mock("../api/activity", () => ({
  getActivityPage: vi
    .fn()
    .mockResolvedValue({ items: [], pagination: { nextCursor: null } }),
}));
vi.mock("@/lib/attention/hooks/use-global-attention", () => ({
  invalidateGlobalAttention: vi.fn(),
}));
const reload = vi.fn();
const listing: WorkflowListingContext = {
  id: "listing-1",
  title: "Wohnung",
  city: "Berlin",
  coldRent: 900,
  status: "published",
  rooms: "2",
  livingArea: 60,
};
function Probe({ showUI = false }: { showUI?: boolean }) {
  const session = useWorkflowSession();
  const { ensureMessages } = session;
  useEffect(() => ensureMessages(), [ensureMessages]);
  return (
    <>
      {showUI ? <MessagesSection model={session.model} /> : null}
      <output aria-label="counts">
        {session.conversationSnapshot?.unreadCount}/
        {session.conversationSnapshot?.pendingPersonalReviewCount}
      </output>
      <output aria-label="messages">
        {session.messages.map((m) => m.body).join(",")}
      </output>
      <output aria-label="error">{session.actionError}</output>
      <button onClick={() => session.ensureMessages(true)}>Retry</button>
      <button onClick={() => void session.review("document-1")}>Review</button>
      <button onClick={() => void session.showMoreActivity()}>
        More activity
      </button>
      <button onClick={() => void session.sendMessage("New message")}>
        Send
      </button>
    </>
  );
}
const initialScope = scopeFor();
function Harness({
  scope = initialScope,
  asOf = "2026-12-11T12:00:00.000Z",
  showUI = false,
}: {
  scope?: ReturnType<typeof scopeFor>;
  asOf?: string;
  showUI?: boolean;
}) {
  const base = createApplicantWorkspace();
  const workspace = {
    ...base,
    asOf,
    conversationSummary: {
      ...base.conversationSummary,
      canCurrentUserSend: true,
    },
  };
  return (
    <WorkspaceFixture scope={scope}>
      <WorkflowSession
        workspace={workspace}
        listing={listing}
        reloadWorkspace={reload}
      >
        <Probe showUI={showUI} />
      </WorkflowSession>
    </WorkspaceFixture>
  );
}
describe("HTTP-owned member messaging", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getConversationHistory)
      .mockReset()
      .mockResolvedValue(
        conversationHistory({
          messages: [],
          unreadCount: 0,
          pendingPersonalReviewCount: 0,
          personalThroughSequence: 20,
        }),
      );
    vi.mocked(acknowledgeConversation).mockReset();
    vi.mocked(sendConversationMessage).mockReset();
  });
  it("keeps the authoritative D1 counters until a successful acknowledgement/refetch", async () => {
    const receipt = deferred<ConversationReadAcknowledgement>();
    const messages = Array.from({ length: 23 }, (_, n) => ({
      ...applicantMessage(n + 1),
      readAt: n < 20 ? applicantMessage().readAt : null,
    }));
    vi.mocked(getConversationHistory)
      .mockResolvedValueOnce(conversationHistory({ messages }))
      .mockResolvedValue(
        conversationHistory({
          messages,
          unreadCount: 0,
          pendingPersonalReviewCount: 0,
          personalThroughSequence: 23,
        }),
      );
    vi.mocked(acknowledgeConversation).mockReturnValue(receipt.promise);
    render(<Harness />);
    await waitFor(() =>
      expect(screen.getByLabelText("counts").textContent).toBe("3/20"),
    );
    expect(acknowledgeConversation).toHaveBeenCalledWith(
      "application-1",
      23,
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
    await act(async () =>
      receipt.resolve({
        markedCount: 3,
        personalAcknowledgedCount: 23,
        personalThroughSequence: 23,
      }),
    );
    await waitFor(() =>
      expect(screen.getByLabelText("counts").textContent).toBe("0/0"),
    );
    expect(invalidateGlobalAttention).toHaveBeenCalledWith("provider");
  });
  it("personally acknowledges already agency-read messages without changing shared attention", async () => {
    const messages = Array.from({ length: 20 }, (_, n) =>
      applicantMessage(n + 1),
    );
    vi.mocked(getConversationHistory)
      .mockResolvedValueOnce(conversationHistory({ messages, unreadCount: 0 }))
      .mockResolvedValue(
        conversationHistory({
          messages,
          unreadCount: 0,
          pendingPersonalReviewCount: 0,
          personalThroughSequence: 20,
        }),
      );
    vi.mocked(acknowledgeConversation).mockResolvedValue({
      markedCount: 0,
      personalAcknowledgedCount: 20,
      personalThroughSequence: 20,
    });
    const view = render(<Harness />);
    await waitFor(() =>
      expect(screen.getByLabelText("counts").textContent).toBe("0/0"),
    );
    expect(acknowledgeConversation).toHaveBeenCalledTimes(1);
    view.rerender(<Harness />);
    expect(acknowledgeConversation).toHaveBeenCalledTimes(1);
    expect(invalidateGlobalAttention).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
  });
  it("retains messages after read failure; retry reads the authoritative cursor before acknowledging again", async () => {
    const history = conversationHistory({
      messages: [applicantMessage()],
      unreadCount: 0,
      pendingPersonalReviewCount: 1,
    });
    vi.mocked(getConversationHistory).mockResolvedValue(history);
    vi.mocked(acknowledgeConversation).mockRejectedValue(new Error("network"));
    render(<Harness />);
    await waitFor(() =>
      expect(screen.getByLabelText("error").textContent).toContain(
        "Lesestatus",
      ),
    );
    expect(screen.getByLabelText("messages").textContent).toContain(
      "Nachricht 1",
    );
    vi.mocked(getConversationHistory).mockResolvedValue({
      ...history,
      pendingPersonalReviewCount: 0,
      personalThroughSequence: 1,
    });
    fireEvent.click(screen.getByText("Retry"));
    await waitFor(() =>
      expect(screen.getByLabelText("error").textContent).toBe(""),
    );
    expect(acknowledgeConversation).toHaveBeenCalledTimes(1);
  });
  it("hides data immediately when membership changes and ignores the old response", async () => {
    const old = deferred<ConversationHistory>(),
      next = deferred<ConversationHistory>();
    vi.mocked(getConversationHistory)
      .mockReturnValueOnce(old.promise)
      .mockReturnValueOnce(next.promise);
    const view = render(<Harness />);
    await waitFor(() =>
      expect(getConversationHistory).toHaveBeenCalledTimes(1),
    );
    const projection = current();
    projection.membership.id = memberB;
    view.rerender(<Harness scope={scopeFor(projection)} />);
    expect(screen.getByLabelText("messages").textContent).toBe("");
    await act(async () =>
      old.resolve(conversationHistory({ messages: [applicantMessage()] })),
    );
    expect(screen.getByLabelText("messages").textContent).toBe("");
    await act(async () =>
      next.resolve(
        conversationHistory({
          messages: [],
          personalThroughSequence: 20,
          pendingPersonalReviewCount: 0,
        }),
      ),
    );
    expect(acknowledgeConversation).not.toHaveBeenCalled();
  });
  it("drops the old authenticated session's cached data before a new response", async () => {
    vi.mocked(getConversationHistory).mockResolvedValue(
      conversationHistory({
        messages: [{ ...applicantMessage(), senderType: "PROVIDER" }],
        personalThroughSequence: 20,
        pendingPersonalReviewCount: 0,
      }),
    );
    render(<Harness />);
    await waitFor(() =>
      expect(screen.getByLabelText("messages").textContent).toContain(
        "Nachricht 1",
      ),
    );
    vi.mocked(getConversationHistory).mockReturnValue(new Promise(() => {}));
    act(() => invalidateCurrentUser());
    expect(screen.getByLabelText("messages").textContent).toBe("");
  });
  it("does not repeat sends after double-click, rerender or an HTTP refresh", async () => {
    const sent =
      deferred<Awaited<ReturnType<typeof sendConversationMessage>>>();
    vi.mocked(sendConversationMessage).mockReturnValue(sent.promise);
    const view = render(<Harness />);
    await waitFor(() => expect(getConversationHistory).toHaveBeenCalled());
    fireEvent.click(screen.getByText("Send"));
    fireEvent.click(screen.getByText("Send"));
    expect(sendConversationMessage).toHaveBeenCalledTimes(1);
    await act(async () =>
      sent.resolve({ ...applicantMessage(), senderType: "PROVIDER" }),
    );
    view.rerender(<Harness />);
    expect(sendConversationMessage).toHaveBeenCalledTimes(1);
  });
  it("clears protected messages when acknowledgement authorization is revoked", async () => {
    vi.mocked(getConversationHistory).mockResolvedValue(conversationHistory());
    vi.mocked(acknowledgeConversation).mockRejectedValue(
      new ApiError(403, "Forbidden"),
    );
    render(<Harness />);
    await waitFor(() =>
      expect(screen.getByLabelText("error").textContent).toContain(
        "Lesestatus",
      ),
    );
    expect(screen.getByLabelText("messages").textContent).toBe("");
    expect(screen.getByLabelText("counts").textContent).toBe("/");
  });
  it("does not let an earlier document failure hide a new message send error", async () => {
    render(<Harness />);
    await waitFor(() => expect(getConversationHistory).toHaveBeenCalled());
    fireEvent.click(screen.getByText("Review"));
    await waitFor(() =>
      expect(screen.getByLabelText("error").textContent).not.toBe(""),
    );
    vi.mocked(sendConversationMessage).mockRejectedValue(new Error("network"));
    fireEvent.click(screen.getByText("Send"));
    await waitFor(() =>
      expect(screen.getByLabelText("error").textContent).toBe(
        applicantWorkflowCopy.messages.sendError,
      ),
    );
  });
  it("preserves clearing the previous action error when loading more activity", async () => {
    render(<Harness />);
    fireEvent.click(screen.getByText("Review"));
    await waitFor(() =>
      expect(screen.getByLabelText("error").textContent).not.toBe(""),
    );
    fireEvent.click(screen.getByText("More activity"));
    await waitFor(() =>
      expect(screen.getByLabelText("error").textContent).toBe(""),
    );
  });
  it("invalidates shared attention after a committed read even if the following GET fails", async () => {
    vi.mocked(getConversationHistory)
      .mockResolvedValueOnce(conversationHistory())
      .mockRejectedValue(new Error("network"));
    vi.mocked(acknowledgeConversation).mockResolvedValue({
      markedCount: 1,
      personalAcknowledgedCount: 1,
      personalThroughSequence: 1,
    });
    render(<Harness />);
    await waitFor(() =>
      expect(screen.getByLabelText("error").textContent).toContain(
        "Lesestatus",
      ),
    );
    expect(invalidateGlobalAttention).toHaveBeenCalledWith("provider");
    expect(screen.getByLabelText("messages").textContent).toContain(
      "Nachricht 1",
    );
    fireEvent.click(screen.getByText("Retry"));
    await waitFor(() =>
      expect(getConversationHistory).toHaveBeenCalledTimes(3),
    );
    expect(acknowledgeConversation).toHaveBeenCalledTimes(1);
  });
  it("ignores a late acknowledgement after switching membership", async () => {
    const receipt = deferred<ConversationReadAcknowledgement>();
    vi.mocked(getConversationHistory).mockResolvedValueOnce(
      conversationHistory(),
    );
    vi.mocked(acknowledgeConversation).mockReturnValue(receipt.promise);
    const view = render(<Harness />);
    await waitFor(() =>
      expect(acknowledgeConversation).toHaveBeenCalledTimes(1),
    );
    vi.mocked(getConversationHistory).mockReturnValue(new Promise(() => {}));
    const projection = current();
    projection.membership.id = memberB;
    view.rerender(<Harness scope={scopeFor(projection)} />);
    await act(async () =>
      receipt.resolve({
        markedCount: 1,
        personalAcknowledgedCount: 1,
        personalThroughSequence: 1,
      }),
    );
    expect(screen.getByLabelText("messages").textContent).toBe("");
    expect(invalidateGlobalAttention).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
  });
  it.each([0, 20])(
    "renders shared unread 3 independently of personal review %s",
    async (pending) => {
      const messages = Array.from({ length: 23 }, (_, n) => ({
        ...applicantMessage(n + 1),
        readAt: n < 20 ? applicantMessage().readAt : null,
      }));
      vi.mocked(getConversationHistory).mockResolvedValue(
        conversationHistory({
          messages,
          pendingPersonalReviewCount: pending,
          personalThroughSequence: pending ? null : 20,
        }),
      );
      vi.mocked(acknowledgeConversation).mockReturnValue(new Promise(() => {}));
      render(<Harness showUI />);
      expect(await screen.findByText("Ungelesen im Team: 3")).not.toBeNull();
      expect(screen.getByText(`Für dich zu prüfen: ${pending}`)).not.toBeNull();
    },
  );
});
