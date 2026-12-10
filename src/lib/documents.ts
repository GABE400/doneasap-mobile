import { Alert } from "react-native";
import * as WebBrowser from "expo-web-browser";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import { API_BASE_URL, getStoredToken } from "./api";

export type DocumentKind = "invoices" | "quotes" | "receipts";

export function getDocumentUrl(kind: DocumentKind, id: string): string {
  return `${API_BASE_URL}/api/${kind}/${encodeURIComponent(id)}/pdf`;
}

export async function viewRemoteDocument(kind: DocumentKind, id: string): Promise<void> {
  if (id.startsWith("local_")) {
    Alert.alert(
      "Sync Required",
      "This offline record hasn't synced to the cloud yet. Tap Sync on the Dashboard first to view its branded PDF."
    );
    return;
  }
  const url = getDocumentUrl(kind, id);
  await WebBrowser.openBrowserAsync(url, {
    presentationStyle: WebBrowser.WebBrowserPresentationStyle.PAGE_SHEET,
    controlsColor: "#FACC15",
    toolbarColor: "#0A0C12",
  });
}

export async function downloadRemotePdf(
  kind: DocumentKind,
  id: string,
  dialogTitle = "Save or Share PDF"
): Promise<void> {
  if (id.startsWith("local_")) {
    Alert.alert(
      "Sync Required",
      "Sync this offline record first so DoneAsap can generate its branded PDF."
    );
    return;
  }
  try {
    const token = await getStoredToken();
    const url = getDocumentUrl(kind, id);
    const res = await fetch(url, {
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    });
    if (!res.ok) {
      Alert.alert("Download Failed", `Could not fetch document (${res.status}).`);
      return;
    }
    const html = await res.text();
    const { uri } = await Print.printToFileAsync({ html });
    const canShare = await Sharing.isAvailableAsync();
    if (canShare) {
      await Sharing.shareAsync(uri, {
        mimeType: "application/pdf",
        UTI: "com.adobe.pdf",
        dialogTitle,
      });
    } else {
      await Print.printAsync({ html });
    }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Could not generate PDF.";
    Alert.alert("PDF Error", msg);
  }
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export async function downloadContractPdf(params: {
  title: string;
  client: string;
  type?: string;
  value?: string;
  status?: string;
  content?: string;
}): Promise<void> {
  try {
    const bodyHtml = escapeHtml(params.content || "No document text provided.").replace(
      /\n/g,
      "<br />"
    );
    const html = `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<style>
  body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #111827; padding: 36px; line-height: 1.6; }
  .header { border-bottom: 2px solid #FACC15; padding-bottom: 16px; margin-bottom: 24px; }
  .badge { display: inline-block; background: #FEF9C3; color: #854D0E; padding: 4px 10px; border-radius: 999px; font-size: 11px; font-weight: 700; text-transform: uppercase; }
  h1 { margin: 10px 0 4px 0; font-size: 22px; }
  .meta { color: #4B5563; font-size: 13px; }
  .content { font-size: 13.5px; white-space: normal; }
</style>
</head>
<body>
  <div class="header">
    <span class="badge">${escapeHtml(params.type || "SOW")} · ${escapeHtml((params.status || "DRAFT").toUpperCase())}</span>
    <h1>${escapeHtml(params.title)}</h1>
    <div class="meta">Client: <strong>${escapeHtml(params.client)}</strong>${params.value ? ` · Value: <strong>${escapeHtml(params.value)}</strong>` : ""}</div>
  </div>
  <div class="content">${bodyHtml}</div>
</body>
</html>`;

    const { uri } = await Print.printToFileAsync({ html });
    const canShare = await Sharing.isAvailableAsync();
    if (canShare) {
      await Sharing.shareAsync(uri, {
        mimeType: "application/pdf",
        UTI: "com.adobe.pdf",
        dialogTitle: `${params.title}.pdf`,
      });
    } else {
      await Print.printAsync({ html });
    }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Could not export contract PDF.";
    Alert.alert("PDF Export Error", msg);
  }
}
