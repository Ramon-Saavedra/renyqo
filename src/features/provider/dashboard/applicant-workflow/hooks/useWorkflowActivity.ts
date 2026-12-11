import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { useOptionalProviderWorkspace } from "@/features/provider/workspaces/scope-context";
import { getActivityPage, type ActivityPageItem } from "../api/activity";

type Status = "idle" | "loading" | "ready" | "error";
// Provider activity retains its own cursor/contract; the Applicant history hook
// has a different API and load model. Keep existing session semantics here.
export function useWorkflowActivity(
  applicationId: string,
  snapshotKey: string,
) {
  const providerOptions = useOptionalProviderWorkspace()?.requestOptions;
  const [items, setItems] = useState<readonly ActivityPageItem[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [status, setStatus] = useState<Status>("idle");
  const [expanded, setExpanded] = useState(false);
  const [generation, setGeneration] = useState(0);
  const [seen, setSeen] = useState(snapshotKey);
  const request = useRef(0);
  if (seen !== snapshotKey) {
    setSeen(snapshotKey);
    setItems([]);
    setCursor(null);
    setStatus(expanded ? "loading" : "idle");
    if (expanded) setGeneration((n) => n + 1);
  }
  useLayoutEffect(() => {
    request.current++;
  }, [snapshotKey]);
  useEffect(
    () => () => {
      request.current++;
    },
    [],
  );
  useEffect(() => {
    if (generation === 0) return;
    const attempt = ++request.current;
    void getActivityPage(applicationId, null, undefined, providerOptions)
      .then((page) => {
        if (request.current !== attempt) return;
        setItems(page.items);
        setCursor(page.pagination.nextCursor);
        setStatus("ready");
      })
      .catch(() => {
        if (request.current === attempt) setStatus("error");
      });
  }, [generation, applicationId, providerOptions]);
  const showMore = useCallback(async () => {
    if (status === "loading") return;
    setExpanded(true);
    const attempt = ++request.current;
    setStatus("loading");
    try {
      const page = await getActivityPage(
        applicationId,
        items.length ? cursor : null,
        undefined,
        providerOptions,
      );
      if (request.current !== attempt) return;
      setItems((current) => {
        const ids = new Set(current.map((item) => item.id));
        return [...current, ...page.items.filter((item) => !ids.has(item.id))];
      });
      setCursor(page.pagination.nextCursor);
      setStatus("ready");
    } catch {
      if (request.current === attempt) setStatus("error");
    }
  }, [applicationId, items, cursor, status, providerOptions]);
  return {
    items,
    cursor,
    status,
    showMore,
    expand: () => setExpanded(true),
    collapse: () => setExpanded(false),
  };
}
