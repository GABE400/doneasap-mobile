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

export async function downloadLocalReceiptPdf(params: {
  receiptNumber: string;
  clientName: string;
  amount: number;
  currency: string;
  rail?: string | null;
  createdAt?: string | null;
  orgName?: string | null;
  cashTendered?: number | null;
  changeGiven?: number | null;
  items?: Array<{ description?: string; quantity?: number; unitPrice?: number }>;
}): Promise<void> {
  try {
    const rowsHtml =
      params.items && params.items.length > 0
        ? params.items
            .map((i) => {
              const qty = Number(i.quantity || 1);
              const price = Number(i.unitPrice || 0);
              return `<tr>
                <td style="padding:8px 0;border-bottom:1px solid #e5e7eb;">${escapeHtml(i.description || "Item")}</td>
                <td style="padding:8px 0;border-bottom:1px solid #e5e7eb;text-align:center;">${qty}</td>
                <td style="padding:8px 0;border-bottom:1px solid #e5e7eb;text-align:right;">${escapeHtml(params.currency)} ${(qty * price).toLocaleString()}</td>
              </tr>`;
            })
            .join("")
        : `<tr>
            <td style="padding:8px 0;border-bottom:1px solid #e5e7eb;">Point of Sale Purchase</td>
            <td style="padding:8px 0;border-bottom:1px solid #e5e7eb;text-align:center;">1</td>
            <td style="padding:8px 0;border-bottom:1px solid #e5e7eb;text-align:right;">${escapeHtml(params.currency)} ${Number(params.amount || 0).toLocaleString()}</td>
          </tr>`;

    const html = `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<style>
  body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #111827; padding: 32px; max-width: 520px; margin: 0 auto; }
  .brand { font-size: 18px; font-weight: 800; letter-spacing: -0.3px; }
  .badge { display: inline-block; background: #DCFCE7; color: #166534; padding: 3px 10px; border-radius: 999px; font-size: 11px; font-weight: 800; margin-top: 6px; }
  .meta { margin: 16px 0; font-size: 13px; color: #4B5563; line-height: 1.6; }
  table { width: 100%; border-collapse: collapse; font-size: 13px; margin-top: 12px; }
  th { text-align: left; font-size: 11px; text-transform: uppercase; color: #6B7280; padding-bottom: 6px; border-bottom: 2px solid #111827; }
  .total { margin-top: 18px; padding-top: 12px; border-top: 2px solid #111827; display: flex; justify-content: space-between; font-size: 17px; font-weight: 800; }
  .footer { margin-top: 28px; font-size: 11px; color: #9CA3AF; text-align: center; }
</style>
</head>
<body>
  <div class="brand">${escapeHtml(params.orgName || "DoneAsap Workspace")}</div>
  <span class="badge">PAID RECEIPT · ${escapeHtml(params.receiptNumber)}</span>
  <div class="meta">
    Customer: <strong>${escapeHtml(params.clientName)}</strong><br/>
    Payment Method: <strong>${escapeHtml(params.rail || "Cash / POS")}</strong><br/>
    Date: ${escapeHtml(params.createdAt ? new Date(params.createdAt).toLocaleString() : new Date().toLocaleString())}
  </div>
  <table>
    <thead>
      <tr>
        <th>Item</th>
        <th style="text-align:center;">Qty</th>
        <th style="text-align:right;">Total</th>
      </tr>
    </thead>
    <tbody>${rowsHtml}</tbody>
  </table>
  <div class="total">
    <span>Total Paid</span>
    <span>${escapeHtml(params.currency)} ${Number(params.amount || 0).toLocaleString()}</span>
  </div>
  ${
    typeof params.cashTendered === "number" && params.cashTendered > 0
      ? `<div style="margin-top:10px;padding-top:10px;border-top:1px dashed #d1d5db;font-size:13px;color:#374151;line-height:1.7;">
          <div style="display:flex;justify-content:space-between;">
            <span>Cash Paid</span>
            <strong>${escapeHtml(params.currency)} ${params.cashTendered.toLocaleString()}</strong>
          </div>
          <div style="display:flex;justify-content:space-between;color:#047857;">
            <span><strong>Change Given</strong></span>
            <strong>${escapeHtml(params.currency)} ${Math.max(
              0,
              Number(params.changeGiven ?? Math.max(0, params.cashTendered - Number(params.amount || 0)))
            ).toLocaleString()}</strong>
          </div>
        </div>`
      : ""
  }
  <div class="footer">Issued via DoneAsap Business OS</div>
</body>
</html>`;

    const { uri } = await Print.printToFileAsync({ html });
    const canShare = await Sharing.isAvailableAsync();
    if (canShare) {
      await Sharing.shareAsync(uri, {
        mimeType: "application/pdf",
        UTI: "com.adobe.pdf",
        dialogTitle: `${params.receiptNumber}.pdf`,
      });
    } else {
      await Print.printAsync({ html });
    }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Could not generate receipt PDF.";
    Alert.alert("Receipt PDF Error", msg);
  }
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
